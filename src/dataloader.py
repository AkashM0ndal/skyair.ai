# Step 1:   Here we just load our data



""" Here We Just put our folder path and get the data of all files."""


# Import Libraries
from langchain_community.document_loaders import TextLoader, DirectoryLoader


# folder loader 

def dir_load(dir_paths: str):
    """ 
    Here We just put our folder path and load your files.

    """
    files= DirectoryLoader(
        path= dir_paths,
        glob= "*.txt",
        show_progress= True,
        loader_cls= TextLoader
    )


    return files.load()




    



























     

























