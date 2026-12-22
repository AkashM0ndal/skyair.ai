
from src import config
from src.llm import create_llm
from src.tools import create_tool



from langchain.agents import create_agent




# Create an agent
def create_sky_agent(llm= create_llm, tools= create_tool, system_prompt= config.LLM_SYSTEM_PROMPT):

    agent= create_agent(
        model=  llm,
        tools=  tools,
        system_prompt=  system_prompt

    )

    return agent