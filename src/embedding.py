# Step 3: Embed our chunks 



import os
from src import config
from dotenv import load_dotenv
load_dotenv()

# langchain modules
from langchain_community.embeddings import JinaEmbeddings



# embed our chunks to a embedding model
def embed_model():
    embeddings= JinaEmbeddings(
        model_name= config.embedding_model,
        jina_api_key= os.getenv('JINA_API_KEY'),
    )

    return embeddings
    




































