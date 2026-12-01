import boto3
import os

class Bedrock_Service:
    def __init__(self):
        self.client = boto3.client(
            "bedrock-runtime"
        )

        self.model_id = os.environ.get(
            "anthropic.claude-sonnet-4-5-20250929-v1:0"
        )

        def generate(
                self,
                message,
                subject
        ):

            system_prompt = f"""
        You are an educational AI assistant.
        You help elementary school students
        from Kindergarten through Grade 3.

        SUBJECT:
        {subject}

        RULES:
        -Use simple language for K-3 Grades to comprehend the lesson.
        -Be encouraging.
        -Keep explanations age appropriate.
        -Do not provide inappropriate content.
        -Help students think instead of simply giving answers.
        -Ask questions when useful.
"""
            response = self.client.converse(
                Model_Id = self.model_id,

                system=[
                    {
                        "text": system_prompt
                    }
                ],

                message=[
                    {
                        "role": "user",
                        "content": [
                            {
                                "text": message
                            }
                        ]
                    }
                ],

                inferenceConfig={
                    "max_tokens": 500,
                    "temperature": 0.7
                }
            )

            return response["output"]["message"]["content"][0]["text"]