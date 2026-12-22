#step 2: Here we chunks our data




import os
from src import config
from langchain_text_splitters import TextSplitter, RecursiveCharacterTextSplitter


def chunking(data: list):
    """Here we just chunks our data into smalller pieces."""

    chunks= RecursiveCharacterTextSplitter(
        chunk_size= config.chunk_size,
        chunk_overlap= config.chunk_overlap,
    )

    return chunks.split_documents(data)






    





        


































