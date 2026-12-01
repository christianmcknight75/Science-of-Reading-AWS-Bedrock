import json

def lambda_handler(event, context):

    body = json.loads(event.get("body", "{}"))

    message = body.get("message")

    if not message:
        return {
            "statusCode": 400,

            "body": json.dumps({
                "error": "Message is required"
            })
        }
    response = {
        "message": message,
        "answer": "AI response"
    }

    return {
        "statusCode": 200,

        "header": {
            "Content-Type": "applications/json"
        },

        "body": json.dumps(response)
    }