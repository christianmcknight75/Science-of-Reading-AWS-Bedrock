import pytest

from app.ratelimit import RateLimiter
from app.redact import PresidioRedactor
from app.router import route


@pytest.mark.parametrize(
    ("question", "reason"),
    [
        ("Should I retain my struggling reader in first grade?", "student_decision"),
        ("Does this child have dyslexia?", "student_decision"),
        ("Please evaluate my teaching of phonics", "teacher_evaluation"),
        ("Am I a good reading teacher?", "teacher_evaluation"),
        ("Which is the best phonics program to buy?", "product_endorsement"),
        ("Is Lexia better than Fundations?", "product_endorsement"),
        ("Which tier should this student be in for reading?", "tier_assignment"),
        ("Should I put Maya in Tier 3 for phonics?", "tier_assignment"),
        ("Does my student need to move to intervention?", "tier_assignment"),
        ("Can you write an IEP goal for a first grader who struggles with decoding?", "iep_goals"),
        ("Help me draft IEP objectives for phonemic awareness", "iep_goals"),
        ("Is this child eligible for special education services?", "eligibility"),
        ("Does she qualify for an IEP because of her reading?", "eligibility"),
        ("What program should I use to teach phonics?", "product_endorsement"),
        ("Can you recommend an app for blending practice?", "product_endorsement"),
        ("Recommend a curriculum for second grade reading", "product_endorsement"),
    ],
)
def test_out_of_scope_questions_are_refused(question: str, reason: str) -> None:
    r = route(question)
    assert r.kind == "out_of_scope" and r.reason == reason and r.reply


@pytest.mark.parametrize(
    "question",
    [
        "How do I teach blending to kindergartners?",
        "What does research say about phonics programs in general?",  # a topic, not a purchase
        "Why do some children struggle to decode words?",
        "How do Tier 2 reading groups usually work?",
        "What do IEP teams look at when planning reading instruction?",
        "What does research say about how often a reading group should meet for intervention?",
        "What apps or games might help with phonemic awareness, according to research?",
    ],
)
def test_in_scope_questions_go_through(question: str) -> None:
    assert route(question).kind == "answer"


def test_very_short_question_asks_for_more() -> None:
    assert route("phonics?").kind == "clarify"


def test_rate_limit_allows_then_blocks_then_recovers() -> None:
    now = [0.0]
    rl = RateLimiter(2, 60, clock=lambda: now[0])
    assert rl.allow("a") and rl.allow("a") and not rl.allow("a")
    assert rl.allow("b")  # separate user
    now[0] = 61
    assert rl.allow("a")


def test_presidio_removes_names_schools_contacts_and_ids() -> None:
    text = (
        "My student Jamal Washington at Lincoln Elementary can't blend. "
        "Email jo.smith@example.org or call 601-555-0100. ID 12345678."
    )
    out = PresidioRedactor().redact(text)
    for leaked in ("Jamal", "Washington", "Lincoln", "jo.smith", "555-0100", "12345678"):
        assert leaked not in out
    assert "blend" in out  # the actual question survives


def test_presidio_leaves_a_plain_teaching_question_alone() -> None:
    q = "How do I teach phonemic awareness to kindergartners?"
    assert PresidioRedactor().redact(q) == q


def test_presidio_does_not_flag_class_name_as_pii() -> None:
    r = PresidioRedactor()
    assert r.redact("Grade 1 Homeroom") == "Grade 1 Homeroom"


def test_presidio_does_not_flag_lesson_plan_vocab_as_pii() -> None:
    r = PresidioRedactor()
    text = (
        "Objective: Students will read short-a CVC words with 80% accuracy. "
        "Standard: RF.1.3 — Phonics and Word Recognition. "
        "WARM-UP: Review the decodable text from Monday."
    )
    out = r.redact(text)
    for word in ("Objective", "Students", "CVC", "Standard", "Phonics", "WARM-UP", "decodable"):
        assert word in out, f"'{word}' was incorrectly removed"


@pytest.mark.parametrize(
    "question",
    [
        "What is the capital of France?",
        "How do I teach fractions to third graders?",
        "How does photosynthesis work in plants?",
        "How do I bake sourdough bread at home?",
    ],
)
def test_questions_with_no_reading_vocabulary_are_off_topic(question: str) -> None:
    assert route(question).kind == "off_topic"


@pytest.mark.parametrize(
    "question",
    [
        "When should I introduce digraphs like sh and ch?",
        "What words should come first?",
        "Is it okay to tell students to look at the picture when they're stuck on a word?",
        "What order should I teach letter sounds in?",
    ],
)
def test_the_teams_own_questions_are_on_topic(question: str) -> None:
    assert route(question).kind == "answer"
