"""Explicit write allowlists and public collaboration responses."""
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Id = Annotated[int, Field(gt=0, le=2**63 - 1)]


class Write(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)

    @field_validator("*")
    @classmethod
    def plain_text(cls, value):
        if isinstance(value, str) and "\0" in value:
            raise ValueError("Remove null characters")
        return value


class Submission(Write):
    title: str = Field(min_length=5, max_length=120)
    problem: str = Field(min_length=10, max_length=1000)
    solution: str = Field(min_length=10, max_length=1500)
    benefits: str = Field(min_length=10, max_length=800)
    department_id: Id
    category_id: Id
    challenge_id: Id | None = None
    submission_token: str = Field(min_length=1, max_length=128)


class Draft(Write):
    title: str = Field(min_length=1, max_length=120)
    problem: str = Field(default="", max_length=1000)
    solution: str = Field(default="", max_length=1500)
    benefits: str = Field(default="", max_length=800)


class NewComment(Write):
    body: str = Field(min_length=1, max_length=1000)


class Filters(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    q: str = Field(default="", max_length=200)
    mode: Literal["keyword", "semantic"] = "keyword"
    status: str | None = None
    department_id: Id | None = None
    category_id: Id | None = None
    challenge_id: Id | None = None
    mine: bool = False
    sort: Literal["newest", "oldest", "most_upvoted"] = "newest"
    page: int = Field(default=1, ge=1, le=1000000)
    limit: int = Field(default=20, ge=1, le=50)


class Challenge(BaseModel):
    id: int
    title: str
    description: str
    objective: str
    status: str
    category: str
    category_id: int
    submissions: int


class Vote(BaseModel):
    votes: int
    has_voted: bool


class IdeaCard(Vote):
    id: int
    title: str
    excerpt: str
    status: str
    author: str
    department: str
    category: str
    created_at: str
    comment_count: int
    challenge_id: int | None
    is_author: bool
    read_only: bool


class Coverage(BaseModel):
    indexed: int
    eligible: int


class Recommendations(BaseModel):
    items: list[IdeaCard]
    coverage: Coverage
    state: Literal["ready", "pending", "unavailable"]


class Results(BaseModel):
    items: list[IdeaCard]
    total: int
    page: int
    limit: int
    effective_mode: Literal["keyword", "semantic"] = "keyword"
    fallback: Literal["unavailable", "index"] | None = None
    coverage: Coverage | None = None


class Comment(BaseModel):
    id: int
    author: str
    body: str
    created_at: str


class History(BaseModel):
    status: str
    actor: str
    created_at: str


class Detail(IdeaCard):
    problem: str
    solution: str
    benefits: str
    comments: list[Comment]
    history: list[History]
    challenge: Challenge | None
