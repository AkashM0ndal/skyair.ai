
"""whole pipeline of the project."""

import os
from dotenv import load_dotenv
load_dotenv()
from src import config
from src.vectorstore import (
    build_vector_store,
    load_vector_store,
    get_similar_chunks,
    get_similar_chunks_with_similarity_score
)
from src.dataloader import dir_load
from src.chunking import chunking
from src.llm import create_llm
from src.tools import create_tool
from src.agent import create_sky_agent
from src.embedding import embed_model





# Data Ingesation
def build_vector_store_for_doc(file_path):
    """Load, split, embed the document, reusing a saved index if available."""

    

    # Load the user doc
    document= dir_load(file_path)
    chunks= chunking(document)
    chunks_embed= embed_model(chunks)


    # store the chunks 
    vector_store= load_vector_store(chunks= chunks_embed)
    return vector_store




# Data Retrieval & Agent Setup

def build_ai(file_path: str):
    """Build the full RAG Agent, ready to answer questions."""

    config.check_api_keys()


    vector_store= build_vector_store_for_doc(file_path)
    retriever= get_similar_chunks(vector_store= vector_store)
    search_tool= create_tool(retriever)
    llm= create_llm()

    agent= create_sky_agent(llm, [search_tool])
    return agent



# Get Answers
def ask_sky(agent, question: str) -> str:
    """Ask a question and return the final answer as plain txt."""

    response= agent.invoke({"messages": [{"role": "user", "content": question}]})
    answer= response["messages"][-1].content
    return answer
    
    




























































