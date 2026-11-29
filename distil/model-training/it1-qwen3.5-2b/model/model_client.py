import argparse
import json

from openai import OpenAI

DEFAULT_CONVERSATION = [{"role": "system", "content": "You edit a wordless, flat-pack assembly manual from a short request that a person typed or spoke (speech can be transcribed with filler words or small errors, and may be in English or German). The user message contains the manual as JSON (\"Manual: {...}\") followed by the request (\"Request: ...\").\n\nAnswer with one assistant turn: a short friendly sentence in English saying what you changed (or answering the question), plus the tool calls that make the change. Rules:\n- Steps are numbered from 1, as in the manual. Use part names exactly as they appear in the manual's parts list.\n- Make only the changes the request asks for. Several changes in one request become several calls, in the order they are asked.\n- Lists (hardware, step hardware, tools, notes) are replaced as a whole: send the complete new list, keeping the items the request does not change.\n- \"Merge steps 1 and 2\" is merge_step with step 2. Merging everything into one step is merge_step for the last step first, down to step 2.\n- Change what the object looks like or add/remove pieces (glass doors, five shelves, no plinth) only with redraw, with a full new description of the object.\n- A question (\"how many screws do I need?\") gets an answer in the sentence and no tool call. A request that is already true gets a sentence saying so and no tool call.\n- A request that has nothing to do with the manual gets a short polite sentence and no tool call."}, {"role": "user", "content": "Manual: {\"title\":\"FLUGSKEPP\",\"object\":\"a small flying machine for houseflies with a bamboo rotor and a cork seat\",\"parts\":[{\"name\":\"rotor blade\",\"count\":4},{\"name\":\"cork seat\",\"count\":1},{\"name\":\"bamboo mast\",\"count\":1},{\"name\":\"wing strut\",\"count\":2},{\"name\":\"tail fin\",\"count\":1}],\"steps\":[{\"step\":1,\"parts\":[\"bamboo mast\"],\"hardware\":[{\"type\":\"screw\",\"count\":2}],\"tool\":\"allen key\",\"say\":\"Attach the mast to the cork seat.\"},{\"step\":2,\"parts\":[\"wing strut\",\"wing strut\"],\"hardware\":[{\"type\":\"dowel\",\"count\":2}],\"tool\":\"allen key\",\"say\":\"Fit both wing struts onto the mast.\"},{\"step\":3,\"parts\":[\"rotor blade\",\"rotor blade\",\"rotor blade\",\"rotor blade\"],\"hardware\":[{\"type\":\"screw\",\"count\":4}],\"tool\":\"allen key\",\"say\":\"Mount the rotor blades on top.\"},{\"step\":4,\"parts\":[\"tail fin\"],\"hardware\":[{\"type\":\"nail\",\"count\":1}],\"tool\":\"hammer\",\"say\":\"Nail the tail fin to the back.\"}],\"hardware\":[{\"type\":\"screw\",\"count\":6},{\"type\":\"dowel\",\"count\":2},{\"type\":\"nail\",\"count\":1}],\"tools\":[\"allen key\",\"hammer\"],\"notes\":[\"soft surface\"],\"people\":1}\nRequest: put the tail fin step before the rotor blades"}]

TOOLS = [{'type': 'function', 'function': {'name': 'set_title', 'description': 'Rename the manual (a one-word invented name in capitals).', 'parameters': {'type': 'object', 'properties': {'value': {'type': 'string'}}, 'required': ['value'], 'additionalProperties': False}}}, {'type': 'function', 'function': {'name': 'set_caption', 'description': 'Replace the caption of one step.', 'parameters': {'type': 'object', 'properties': {'step': {'type': 'integer', 'description': 'step number, counted from 1, as in the manual'}, 'value': {'type': 'string'}}, 'required': ['step', 'value'], 'additionalProperties': False}}}, {'type': 'function', 'function': {'name': 'move_part', 'description': 'Move every piece with this part name into the given step.', 'parameters': {'type': 'object', 'properties': {'part': {'type': 'string', 'description': "a part name copied exactly from the manual's parts list"}, 'step': {'type': 'integer', 'description': 'step number, counted from 1, as in the manual'}}, 'required': ['part', 'step'], 'additionalProperties': False}}}, {'type': 'function', 'function': {'name': 'merge_step', 'description': 'Merge the given step into the step before it (step must be 2 or more). To merge steps 1 and 2, call merge_step with step 2.', 'parameters': {'type': 'object', 'properties': {'step': {'type': 'integer', 'description': 'step number, counted from 1, as in the manual'}}, 'required': ['step'], 'additionalProperties': False}}}, {'type': 'function', 'function': {'name': 'split_step', 'description': 'Split one step so each part name in it becomes its own step.', 'parameters': {'type': 'object', 'properties': {'step': {'type': 'integer', 'description': 'step number, counted from 1, as in the manual'}}, 'required': ['step'], 'additionalProperties': False}}}, {'type': 'function', 'function': {'name': 'swap_steps', 'description': 'Swap the order of two steps.', 'parameters': {'type': 'object', 'properties': {'a': {'type': 'integer', 'description': 'step number, counted from 1, as in the manual'}, 'b': {'type': 'integer', 'description': 'step number, counted from 1, as in the manual'}}, 'required': ['a', 'b'], 'additionalProperties': False}}}, {'type': 'function', 'function': {'name': 'set_part_count', 'description': 'Set how many pieces of one part come in the box.', 'parameters': {'type': 'object', 'properties': {'part': {'type': 'string', 'description': "a part name copied exactly from the manual's parts list"}, 'value': {'type': 'integer'}}, 'required': ['part', 'value'], 'additionalProperties': False}}}, {'type': 'function', 'function': {'name': 'set_hardware', 'description': "Replace the whole hardware list of the manual's inventory page (give the complete new list, keeping items the request does not change).", 'parameters': {'type': 'object', 'properties': {'value': {'type': 'array', 'description': 'hardware items', 'items': {'type': 'object', 'properties': {'type': {'type': 'string', 'description': 'one of: screw, dowel, cam lock, cam lock bolt, bolt, nut, washer, nail, plug, shelf pin, clip, foot, glide, caster, hinge, drawer runner, bracket, wall bracket, allen key, wrench, glue'}, 'count': {'type': 'integer'}, 'size': {'type': 'string', 'description': "optional, e.g. '4x30 mm'"}}, 'required': ['type', 'count']}}}, 'required': ['value'], 'additionalProperties': False}}}, {'type': 'function', 'function': {'name': 'set_step_hardware', 'description': 'Replace the hardware used in one step (complete list for that step).', 'parameters': {'type': 'object', 'properties': {'step': {'type': 'integer', 'description': 'step number, counted from 1, as in the manual'}, 'value': {'type': 'array', 'description': 'hardware items', 'items': {'type': 'object', 'properties': {'type': {'type': 'string', 'description': 'one of: screw, dowel, cam lock, cam lock bolt, bolt, nut, washer, nail, plug, shelf pin, clip, foot, glide, caster, hinge, drawer runner, bracket, wall bracket, allen key, wrench, glue'}, 'count': {'type': 'integer'}, 'size': {'type': 'string', 'description': "optional, e.g. '4x30 mm'"}}, 'required': ['type', 'count']}}}, 'required': ['step', 'value'], 'additionalProperties': False}}}, {'type': 'function', 'function': {'name': 'set_tools', 'description': 'Replace the list of tools needed (e.g. allen key, screwdriver, hammer, wrench).', 'parameters': {'type': 'object', 'properties': {'value': {'type': 'array', 'items': {'type': 'string'}}}, 'required': ['value'], 'additionalProperties': False}}}, {'type': 'function', 'function': {'name': 'set_notes', 'description': "Replace the safety notes (complete new list, e.g. 'two people', 'anchor to wall', 'soft surface').", 'parameters': {'type': 'object', 'properties': {'value': {'type': 'array', 'items': {'type': 'string'}}}, 'required': ['value'], 'additionalProperties': False}}}, {'type': 'function', 'function': {'name': 'set_people', 'description': 'Set how many people the assembly needs (1 to 4).', 'parameters': {'type': 'object', 'properties': {'value': {'type': 'integer'}}, 'required': ['value'], 'additionalProperties': False}}}, {'type': 'function', 'function': {'name': 'redraw', 'description': 'Only when the request changes what the object looks like or adds/removes pieces: a full new one-sentence description of the object for the illustrator.', 'parameters': {'type': 'object', 'properties': {'description': {'type': 'string'}}, 'required': ['description'], 'additionalProperties': False}}}]

SAMPLING = {'temperature': 1.0, 'top_p': 1.0}

EXTRA_SAMPLING = {'top_k': 20}

RESPONSE_FORMAT = None


class DistilLabsLLM(object):
    def __init__(self, model_name: str, base_url: str, api_key: str = "EMPTY"):
        self.model_name = model_name
        self.client = OpenAI(base_url=base_url, api_key=api_key)

    def invoke(self, conversation_history: list[dict]):
        if not conversation_history or conversation_history[0].get("role") != "system":
            raise ValueError("The conversation must start with a system message")
        messages = conversation_history

        tool_kwargs = {"tools": TOOLS, "tool_choice": "auto"} if TOOLS else {}
        response_kwargs = {"response_format": RESPONSE_FORMAT} if RESPONSE_FORMAT else {}
        chat_response = self.client.chat.completions.create(
            model=self.model_name,
            messages=messages,
            **SAMPLING,
            **tool_kwargs,
            **response_kwargs,
            extra_body={"chat_template_kwargs": {"enable_thinking": False}, **EXTRA_SAMPLING},
        )
        return chat_response.choices[0].message


def to_openai_arguments(tool_call, i):
    if not isinstance(tool_call["function"]["arguments"], str):
        tool_call["function"]["arguments"] = json.dumps(tool_call["function"]["arguments"], ensure_ascii=False)
    if "id" not in tool_call:
        tool_call["id"] = str(i)
    return tool_call


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    # --conversation takes a JSON conversation (list of role/content messages, the system
    # message first); defaults to the bundled example conversation when omitted.
    parser.add_argument("--conversation", type=str, default=None, required=False)
    parser.add_argument("--api-key", type=str, default="EMPTY", required=False)
    parser.add_argument("--model", type=str, default="model", required=False)
    parser.add_argument("--base-url", type=str, default="http://127.0.0.1:8000/v1", required=False)
    args = parser.parse_args()

    conversation = json.loads(args.conversation) if args.conversation else DEFAULT_CONVERSATION
    for msg in conversation:
        if "tool_calls" in msg:
            msg["tool_calls"] = [to_openai_arguments(t, i) for i, t in enumerate(msg["tool_calls"])]

    client = DistilLabsLLM(model_name=args.model, base_url=args.base_url, api_key=args.api_key)

    answer = client.invoke(conversation)
    print(answer.model_dump_json(exclude_none=True))