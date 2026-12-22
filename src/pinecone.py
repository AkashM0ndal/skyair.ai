# VectorDB Creation
"""Here we just create the pinecone module that helps us to store the embeddings"""



def get_pinecone_():
    from pinecone import Pinecone
    import os
    from dotenv import load_dotenv
    load_dotenv()
    pc= Pinecone(api_key= os.getenv("PINECONE_API_KEY"))
    index= pc.Index(host= os.getenv("PINECONE_HOST_NAME"))

    return pc, index













