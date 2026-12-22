from dotenv import load_dotenv
load_dotenv()
import os



# Here We have the all the Hard Coded values




# chunking
chunk_size= 500
chunk_overlap= 500 * 0.2



# embedding
embedding_model= "jina-embeddings-v2-base-en"
JINA_API_KEY= os.getenv('JINA_API_KEY')



# vectorstore
TOP_K= 5


# LLM
LLM_MODEL_NAME="openai/gpt-oss-20b"
LLM_API_KEY= os.getenv("GROQ_API_KEY")
LLM_TEMPERATURE= 0.4

LLM_SYSTEM_PROMPT="""
    your are a friendly HR assistant.
    My org name is Sky Company Pvt Ltd.
    Always use the search_hr_policy tool to look up
    facts before answering
    If the answer isn't in the search results, say you don't know " 
    Instead of guessing.
"""


# Check all api keys are available or not

def check_api_keys() -> None:
    if not LLM_API_KEY:
        raise ValueError("Missing LLM API KEY. Please add it.")

    if not JINA_API_KEY: 
        raise ValueError("Missing Embedding Model API KEY. Please add it.")
        




# Qdrant VectorStore

QDRANT_URL= os.getenv("QDRANT_URL")
QDRANT_API_KEY= os.getenv("QDRANT_API_KEY")
QDRANT_COLLECTION_NAME= os.getenv("QDRANT_COLLECTION_NAME")


if not QDRANT_URL:
    raise ValueError('Missing QDRANT_URL. Please add it to your secrets or .env file.')
if not QDRANT_API_KEY:
    raise ValueError('Missing QDRANT_API_KEY. Please add it to your secrets or .env file.')












