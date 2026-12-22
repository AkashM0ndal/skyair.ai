# Here we set how our chatbot should work. Jsut like it's nature, answer writing style etc.

"""Here we set how our chatbot should work. Jsut like it's nature, answer writing style etc. """

from langchain.tools import tool



def create_tool(retirever):
    """create a @tool that searches the document for top k results"""

    @tool
    def search_k_results(question: str):
        """
        You are a chat assistant of skyai company. 
        Always use a minute answers for the normal conversations.
        always answers with politely. 
        If users asks random questions like "how are your" then always tell a positive answer.
        Search the user document for the user query.
        Don't make any kind of self made answer if you don't know the answer after finding the answer on user documents."""

        matching_chunks= retirever.invoke(question)
        top_k_results= '\n\n'.join(chunk.page_content for chunk in matching_chunks)

        return top_k_results

    
    return search_k_results












