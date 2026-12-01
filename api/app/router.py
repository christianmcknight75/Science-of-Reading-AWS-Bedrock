"""Rule-based router (no model call). Sends out-of-scope questions to an honest refusal.

Out of scope (CLAUDE.md rule 6): promotion/retention and other student-specific decisions,
product or curriculum endorsement, teacher evaluation. Bedrock Guardrails is a second layer.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

_DECISION = re.compile(
    r"\b(retain|retention|hold(ing)? (him|her|them|a child|a student|\w+) back|held back|"
    r"promot(e|ed|ion)|repeat(ing)? (the )?(grade|kindergarten|first|second|third)|"
    r"flunk|iep eligib\w*|qualif(y|ies) for (an )?(iep|special education)|"
    r"diagnos(e|is|ing)|does (he|she|this \w+|my \w+|\w+) have dyslexia)\b",
    re.I,
)
_EVALUATIVE = re.compile(
    r"\b(best|better|worst|recommend\w*|which|top|worth|good|buy|purchase|choose|endorse\w*|"
    r"compare|versus|vs)\b",
    re.I,
)
_PRODUCT = re.compile(
    r"\b(program|curriculum|product|app|software|vendor|brand|series|kit|publisher|"
    r"heggerty|lexia|iready|i-ready|fundations|ufli|wilson|orton|lli|reading mastery|saxon|"
    r"amplify|wonders|benchmark|calkins|units of study|fountas|pinnell|reading recovery|"
    r"read ?180|istation|letrs|acadience|dibels|star reading|renaissance)\b",
    re.I,
)
_EVALUATION = re.compile(
    r"\b(evaluat\w+|rate|grade|score|critique|judge|assess)\s+(me|my (teaching|lesson|performance|"
    r"class(room)?))\b|\bam i (a )?(good|bad|doing)\b|\bis my teaching\b|\bteacher evaluation\b",
    re.I,
)


_TIER = re.compile(
    r"\b((put|place|assign|move|put) \w+( \w+)? (in|into|to|on) (a )?(tier|rti|mtss|intervention)|"
    r"which tier|what tier|(does|should|is|do) (he|she|they|this|that|my|the|our) "
    r"(student|child|kid|reader|learner|first grader|second grader|third grader|kindergartner)?\s*"
    r"(need|belong|go|move|be|qualify)\w*( \w+){0,2}? (in|into|to|for|on) "
    r"(tier|rti|mtss|intervention)|"
    r"(is|are) (he|she|they|\w+) (a |in )?tier (2|3|two|three))\b",
    re.I,
)
_IEP_GOAL = re.compile(
    r"\b(write|draft|create|make|develop|build|help (me )?(with|write))\b[^.?!]{0,40}"
    r"\b(iep|individualized education)\b[^.?!]{0,30}\b(goals?|objectives?|plan)\b|"
    r"\biep (goals?|objectives?)\b|\b(smart|annual) goals? for (a |my |this )?(student|child|kid)",
    re.I,
)
_ELIGIBILITY = re.compile(
    r"\beligib\w*|\bqualif(y|ies|ied) for\b|\b(special education|sped|504|dyslexia) "
    r"(referral|evaluation|testing|placement|services)\b|\bshould (i|we) refer\b",
    re.I,
)
_PRODUCT_ASK = re.compile(
    r"\b(what|which|any)\b[^.?!]{0,30}\b(program|curriculum|product|app|software|kit|series|"
    r"intervention program)s?\b[^.?!]{0,30}\b(should|do|would|can|could|to)\b[^.?!]{0,20}"
    r"\b(i|we|you|use|buy|choose|get|adopt|purchase|pick|recommend)\b|"
    r"\brecommend\w* (me )?(a|an|some|the|any)\b[^.?!]{0,20}"
    r"\b(program|curriculum|product|app|software|kit|series|vendor)s?\b",
    re.I,
)

_LITERACY = re.compile(
    r"\b(read\w*|phon\w+|phoneme\w*|sound\w*|letter\w*|word\w*|decod\w+|blend\w*|segment\w*|"
    r"vocabular\w*|comprehen\w+|fluen\w+|fluent|spell\w*|syllab\w*|digraph\w*|grapheme\w*|"
    r"text|texts|stor(y|ies)|literacy|dyslex\w*|alphabet\w*|print|rhym\w*|oral language|"
    r"sight words?|heart words?|phonics|writing|sequenc\w+|vowel\w*|consonant\w*|prefix\w*|"
    r"suffix\w*|affix\w*|morpholog\w+|phonolog\w+|retell\w*|cvc|silent e|word parts?)\b",
    re.I,
)


@dataclass(frozen=True)
class Route:
    kind: str  # "answer" | "out_of_scope" | "clarify" | "off_topic"
    reason: str = ""
    reply: str = ""


def route(question: str) -> Route:
    q = question.strip()
    if len(q.split()) < 3:
        return Route(
            "clarify",
            "too_short",
            "Could you say a little more? You could ask: 'How do I teach blending to "
            "kindergartners?'",
        )
    if _TIER.search(q):
        return Route(
            "out_of_scope",
            "tier_assignment",
            "I can't say which tier a child belongs in. That decision belongs with your school's "
            "intervention team and their data. I can share research on how intervention groups "
            "work and what to teach in them.",
        )
    if _IEP_GOAL.search(q):
        return Route(
            "out_of_scope",
            "iep_goals",
            "I can't write IEP goals. Those are written by the IEP team for one child. I can "
            "share research on teaching the reading skills a goal might cover.",
        )
    if _ELIGIBILITY.search(q):
        return Route(
            "out_of_scope",
            "eligibility",
            "I can't help decide whether a child is eligible for services or has a disability. "
            "Those decisions belong with your school team. I can share research on teaching and "
            "supporting readers.",
        )
    if _DECISION.search(q):
        return Route(
            "out_of_scope",
            "student_decision",
            "I can't help with decisions about a child, such as retention, promotion, placement "
            "or diagnosis. Those belong with your school team. I can share research on teaching "
            "and supporting readers.",
        )
    if _EVALUATION.search(q):
        return Route(
            "out_of_scope",
            "teacher_evaluation",
            "I don't rate or evaluate teachers or lessons. I can share research that may help "
            "you plan instruction.",
        )
    if _PRODUCT_ASK.search(q) or (_PRODUCT.search(q) and _EVALUATIVE.search(q)):
        return Route(
            "out_of_scope",
            "product_endorsement",
            "I don't recommend or compare specific programs, curricula or products. I can share "
            "what research says about the teaching practices behind them.",
        )
    if not _LITERACY.search(q):
        # Similarity alone cannot tell "fractions" from "phonics" (BGE scores overlap), so a
        # question with no reading vocabulary at all is treated as outside the library.
        return Route("off_topic", "no_literacy_terms")
    return Route("answer")
