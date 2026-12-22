from __future__ import annotations

import logging
import shutil
import tempfile
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from src import config
from src.agent import create_sky_agent
from src.chunking import chunking
from src.dataloader import dir_load
from src.llm import create_llm
from src.pipeline import ask_sky
from src.tools import create_tool
from src.vectorstore import (
    build_vector_store,
    get_similar_chunks,
    load_vector_store,
    vector_store_exists,
)
from src.vectorstore import build_vector_store, get_similar_chunks



# ---------------------------------------------------------------------------
# Logging and Upload Validation Constants
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("sky_rag_api")

BASE_DIR: Path = Path(__file__).resolve().parent
STATIC_DIR: Path = BASE_DIR / "static"

MAX_FILES: int = 5
MAX_TOTAL_SIZE_BYTES: int = 50 * 1024 * 1024
READ_CHUNK_SIZE_BYTES: int = 1024 * 1024
ALLOWED_EXTENSIONS: set[str] = {".txt"}
SIZE_EXCEEDED_MESSAGE: str = "please put total file size within 50 Mb"

# In-memory registry mapping each `session_id` to its initialized RAG agent.
AGENT_SESSIONS: Dict[str, Any] = {}
DEFAULT_SESSION_KEY: str = "default"


# ---------------------------------------------------------------------------
# Application Lifespan
# ---------------------------------------------------------------------------
@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("TASK [Startup]: Checking required API keys in configuration...")
    config.check_api_keys()
    logger.info("TASK [Startup]: API keys verified. Sky RAG API is ready.")
    yield
    logger.info("TASK [Shutdown]: Clearing in-memory agent sessions...")
    AGENT_SESSIONS.clear()


# ---------------------------------------------------------------------------
# Initialize FastAPI App & Static Files
# ---------------------------------------------------------------------------
app = FastAPI(
    title="Sky Company Agentic RAG API",
    description=(
        "FastAPI service for uploading up to 5 `.txt` documents (50 MB total max), "
        "serving the chatbot UI from `/static`, and answering user questions before "
        "or after document upload."
    ),
    version="1.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/", include_in_schema=False)
async def root():
    index_file = STATIC_DIR / "index.html"
    if index_file.exists():
        return FileResponse(str(index_file))
    return {"message": "Sky Company Agentic RAG API is running. Visit /docs to use it."}


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------
class HealthResponse(BaseModel):
    status: str = Field(..., description="Current operational status of the API.")
    active_sessions: int = Field(..., description="Number of active RAG agent sessions.")
    max_files: int = Field(..., description="Maximum `.txt` files allowed per upload.")
    max_total_mb: int = Field(..., description="Maximum combined upload size in MB.")


class UploadResponse(BaseModel):
    session_id: str = Field(..., description="Unique session ID used to query this agent.")
    message: str = Field(..., description="Summary message of the completed task.")
    files_uploaded: List[str] = Field(..., description="Sanitized names of accepted `.txt` files.")
    total_size_mb: float = Field(..., description="Combined size of uploaded files in MB.")
    documents_loaded: int = Field(..., description="Count of LangChain documents loaded.")
    chunks_created: int = Field(..., description="Count of text chunks produced after splitting.")


class AskRequest(BaseModel):
    session_id: Optional[str] = Field(
        default=None,
        description="Optional session ID from `/upload`. Omit to query before upload.",
    )
    question: str = Field(
        ...,
        min_length=1,
        description="User question to be answered by the RAG agent.",
    )


class AskResponse(BaseModel):
    session_id: str = Field(..., description="Session ID that processed the question.")
    question: str = Field(..., description="Original question asked by the user.")
    answer: str = Field(..., description="Plain-text answer generated by the RAG agent.")


class DeleteSessionResponse(BaseModel):
    session_id: str = Field(..., description="ID of the removed session.")
    message: str = Field(..., description="Confirmation message.")


# ---------------------------------------------------------------------------
# Helpers: Validation, Storage, Pipeline & Default Pre-Upload Agent
# ---------------------------------------------------------------------------
def _validate_file_count_and_types(files: List[UploadFile]) -> None:
    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please upload at least one .txt file.",
        )

    if len(files) > MAX_FILES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"You can upload a maximum of {MAX_FILES} documents at a time.",
        )

    for upload in files:
        filename = (upload.filename or "").strip()
        if not filename:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="One of the uploaded files is missing a filename.",
            )

        ext = Path(filename).suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid file type for '{filename}'. Only .txt files are allowed.",
            )


async def _save_and_validate_total_size(
    files: List[UploadFile],
    destination_dir: Path,
) -> tuple[List[str], int]:
    total_bytes = 0
    saved_filenames: List[str] = []

    for index, upload in enumerate(files, start=1):
        original_name = Path(upload.filename or f"document_{index}.txt").name
        safe_filename = f"{index}_{original_name}"
        target_path = destination_dir / safe_filename

        file_bytes = 0
        try:
            with target_path.open("wb") as out_file:
                while True:
                    chunk = await upload.read(READ_CHUNK_SIZE_BYTES)
                    if not chunk:
                        break

                    file_bytes += len(chunk)
                    total_bytes += len(chunk)

                    if total_bytes > MAX_TOTAL_SIZE_BYTES:
                        logger.warning(
                            "TASK [Size Check]: Upload rejected (exceeded 50 MB limit)."
                        )
                        raise HTTPException(
                            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                            detail=SIZE_EXCEEDED_MESSAGE,
                        )

                    out_file.write(chunk)
        finally:
            await upload.close()

        if file_bytes == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"The file '{original_name}' is empty. Please upload non-empty .txt files.",
            )

        saved_filenames.append(original_name)

    return saved_filenames, total_bytes


def _run_rag_ingestion_and_build_agent(folder_path: str) -> tuple[Any, int, int]:
    logger.info("TASK [1/8 - Config Check]: Verifying API keys...")
    config.check_api_keys()

    logger.info("TASK [2/8 - Load Documents]: Loading .txt files from %s", folder_path)
    documents = dir_load(folder_path)
    if not documents:
        raise ValueError("No readable text content was found in the uploaded .txt files.")

    logger.info("TASK [3/8 - Chunking]: Splitting %d documents into chunks...", len(documents))
    chunks = chunking(documents)
    if not chunks:
        raise ValueError("Chunking produced zero chunks from the uploaded documents.")

    logger.info("TASK [4/8 - Vector Store]: Embedding and storing %d chunks...", len(chunks))
    # Uses build_vector_store(chunks) from src/vectorstore.py
    vector_store = build_vector_store(chunks=chunks)

    if not hasattr(vector_store, "as_retriever"):
        raise RuntimeError(
            "build_vector_store() did not return a vector store instance with `.as_retriever`."
        )

    logger.info("TASK [5/8 - Retriever]: Creating top-k similarity retriever (k=%d)...", config.TOP_K)
    retriever = get_similar_chunks(vector_store=vector_store)

    logger.info("TASK [6/8 - Tool Setup]: Creating document search tool...")
    search_tool = create_tool(retriever)

    logger.info("TASK [7/8 - LLM Setup]: Initializing LLM (%s)...", config.LLM_MODEL_NAME)
    llm = create_llm()

    logger.info("TASK [8/8 - Agent Setup]: Building Sky Agent...")
    agent = create_sky_agent(llm=llm, tools=[search_tool])

    return agent, len(documents), len(chunks)


def _get_or_create_default_agent() -> Any:
    """
    Build or reuse a default agent so users can ask questions BEFORE uploading docs.
    Uses the existing Pinecone index if present; otherwise falls back to a no-tool
    agent that gently prompts the user to upload `.txt` files for document-specific Q&A.
    """
    if DEFAULT_SESSION_KEY in AGENT_SESSIONS:
        return AGENT_SESSIONS[DEFAULT_SESSION_KEY]

    config.check_api_keys()
    llm = create_llm()

    tools = []
    try:
        if vector_store_exists():
            logger.info("TASK [Default Agent]: Connecting to existing Pinecone vector store...")
            vector_store = load_vector_store()
            retriever = get_similar_chunks(vector_store=vector_store)
            tools = [create_tool(retriever)]
        else:
            logger.info("TASK [Default Agent]: No existing vectors found; starting without retriever.")
    except Exception as exc:
        logger.warning("TASK [Default Agent]: Could not attach existing vector store (%s).", exc)

    agent = create_sky_agent(llm=llm, tools=tools)
    AGENT_SESSIONS[DEFAULT_SESSION_KEY] = agent
    return agent


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------
@app.get("/health", response_model=HealthResponse, summary="Health Check")
async def health_check() -> HealthResponse:
    return HealthResponse(
        status="ok",
        active_sessions=len(AGENT_SESSIONS),
        max_files=MAX_FILES,
        max_total_mb=MAX_TOTAL_SIZE_BYTES // (1024 * 1024),
    )


@app.post(
    "/upload",
    response_model=UploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload .txt Documents & Build RAG Agent",
)
async def upload_documents(
    files: List[UploadFile] = File(
        ...,
        description="Between 1 and 5 `.txt` files with combined size <= 50 MB.",
    ),
) -> UploadResponse:
    _validate_file_count_and_types(files)

    temp_dir = Path(tempfile.mkdtemp(prefix="sky_rag_upload_"))
    try:
        saved_filenames, total_bytes = await _save_and_validate_total_size(
            files=files,
            destination_dir=temp_dir,
        )

        agent, documents_loaded, chunks_created = _run_rag_ingestion_and_build_agent(
            folder_path=str(temp_dir),
        )

        session_id = str(uuid.uuid4())
        AGENT_SESSIONS[session_id] = agent

        logger.info(
            "TASK [Complete]: Session %s created (%d files, %.2f MB, %d chunks).",
            session_id,
            len(saved_filenames),
            total_bytes / (1024 * 1024),
            chunks_created,
        )

        return UploadResponse(
            session_id=session_id,
            message="Documents processed and RAG agent is ready for questions.",
            files_uploaded=saved_filenames,
            total_size_mb=round(total_bytes / (1024 * 1024), 4),
            documents_loaded=documents_loaded,
            chunks_created=chunks_created,
        )
    except HTTPException:
        raise
    except ValueError as exc:
        logger.exception("TASK [Error]: Invalid document content or config.")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        logger.exception("TASK [Error]: Failed while running the RAG ingestion pipeline.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to process documents and build agent: {exc}",
        ) from exc
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
        logger.info("TASK [Cleanup]: Removed temporary directory %s", temp_dir)


@app.post("/ask", response_model=AskResponse, summary="Ask the RAG Agent a Question")
async def ask_question(payload: AskRequest) -> AskResponse:
    clean_question = payload.question.strip()
    if not clean_question:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Question cannot be blank.",
        )

    # Allow queries both BEFORE (default agent) and AFTER (uploaded session agent) upload.
    if payload.session_id:
        agent = AGENT_SESSIONS.get(payload.session_id)
        active_session_id = payload.session_id
        if agent is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=(
                    f"Session '{payload.session_id}' was not found. "
                    "Please upload documents again or start a new chat."
                ),
            )
    else:
        try:
            agent = _get_or_create_default_agent()
            active_session_id = DEFAULT_SESSION_KEY
        except Exception as exc:
            logger.exception("TASK [Error]: Failed to initialize default agent.")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to initialize default agent: {exc}",
            ) from exc

    try:
        logger.info("TASK [Query]: Running agent for session %s...", active_session_id)
        answer = ask_sky(agent=agent, question=clean_question)
        return AskResponse(
            session_id=active_session_id,
            question=clean_question,
            answer=answer,
        )
    except Exception as exc:
        logger.exception("TASK [Error]: Agent failed while answering the question.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate answer: {exc}",
        ) from exc


@app.delete(
    "/sessions/{session_id}",
    response_model=DeleteSessionResponse,
    summary="Delete Agent Session",
)
async def delete_session(session_id: str) -> DeleteSessionResponse:
    if session_id not in AGENT_SESSIONS:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Session '{session_id}' not found.",
        )

    del AGENT_SESSIONS[session_id]
    logger.info("TASK [Cleanup]: Deleted session %s.", session_id)
    return DeleteSessionResponse(
        session_id=session_id,
        message="Session deleted successfully.",
    )
