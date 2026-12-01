import boto3
import os

class RetrievalService:
    def __init__(self):
        self.client = boto3.client(
            "bedrock-agent-runtime"
        )

        self.knowledge_base_id = os.environ.get(
            "KNOWLEDGE BASE ID"
        )

        def rectrieve(self, query):
            response = self.client.rectrieve(
                knowledgeBaseID = self.knowledge_base_id,

                rectrieval_Query={
                    "text": query
                },

                retrieval_Configuration={
                    "vectorSearchConfiguration": {
                        "numberOfResults": 5
                    }
                }
            )

            return response["rectrivalResults"]