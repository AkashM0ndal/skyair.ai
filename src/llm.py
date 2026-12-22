#

from src import config
from langchain_groq import ChatGroq

"""Creates the LLM for the RAG. The brain of the RAG system."""

def create_llm(model_name= config.LLM_MODEL_NAME, model_api_key= config.LLM_API_KEY, model_temperature= config.LLM_TEMPERATURE):

    llm= ChatGroq(
        model= model_name,
        api_key= model_api_key,
        temperature= model_temperature
    )

    return llm


























