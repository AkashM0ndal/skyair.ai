"""store chunk embeddings in pinecone cloud so we can search them later."""
import os
from src import config
from dotenv import load_dotenv
from src.embedding import embed_model
from langchain_pinecone import PineconeVectorStore
from pinecone import Pinecone, ServerlessSpec
load_dotenv()



def _get_pinecone_index():
    pinecone_api_key= os.getenv("PINECONE_API_KEY")
    index_name= os.getenv('PINECONE_INDEX_NAME', "skyai-vectors")
    pc= Pinecone(api_key= pinecone_api_key)
    if index_name not in pc.list_indexes().names():
        pc.create_index(
            name= index_name,
            dimension= 768,
            metric= "cosine",
            spec= ServerlessSpec(
                cloud= "aws",
                region= "us-east-1"
            ),
        )
    return pc.Index(index_name)



# 1. Build vector store

def build_vector_store(chunks):
    """Embed every chunks and upload it into a pinecone cloud collection."""

    # define pinecone
    embeddings_model= embed_model()
    pc= Pinecone(api_key= os.getenv('PINECONE_API_KEY'))
    index= _get_pinecone_index()
    vector_store= PineconeVectorStore(
        index= index,
        pinecone_api_key= os.getenv("PINECONE_API_KEY"),
        embedding= embeddings_model
    )
    vector_store.add_documents(chunks)
    return vector_store



# 2. load existing vector store (Connect without re-uploading)

def load_vector_store():
    """Connect to a PInecone index that was already populated."""

    embeddings_model= embed_model()
    index= _get_pinecone_index()

    return PineconeVectorStore(
        index= index,
        embedding= embeddings_model
    )


# 3. Check if index exists and has vectors
def vector_store_exists() -> bool:
    """Check if the Pinecone index exists and contains stored vectors."""
    pc = Pinecone(api_key=os.getenv("PINECONE_API_KEY"))
    index_name = os.getenv("PINECONE_INDEX_NAME", "skyai-vectors")
    
    if index_name not in pc.list_indexes().names():
        return False
        
    stats = pc.Index(index_name).describe_index_stats()
    return stats.total_vector_count > 0



# 4. retrieve k no. chunks
def get_similar_chunks(vector_store, k: int= config.TOP_K):
    """Turn a vector store into a retriever 
    that return the top-k matching chunks for our query
    based on similarity search."""
    matching_results= vector_store.as_retriever(search_type= "similarity", search_kwargs= {'k': k})
    return matching_results


def get_similar_chunks_with_similarity_score(query, vector_store, k: int= config.TOP_K):
    """Here we get the similer chunks alongside the similarity score.
    """
    results_with_score= vector_store.similarity_search_with_score(query, k)
    return results_with_score



































