"""Structured outputs and cross-checks against the exact evidence sent."""
import re
from typing import Annotated, Literal

from pydantic import Field, StringConstraints, field_validator

from .contracts import Draft, Id, Write

Short = Annotated[str, StringConstraints(min_length=1, max_length=160)]
Observation = Annotated[str, StringConstraints(min_length=1, max_length=260)]
Text = Annotated[str, StringConstraints(min_length=1, max_length=480)]
SourceField = Literal["title", "problem", "solution", "benefits", "challenge"]


class CategoryDraft(Draft):
    problem: str = Field(min_length=10, max_length=1000)
    fictional: Literal[True]


class Generate(Write):
    fictional: Literal[True]
    refresh: bool = False


class Category(Write):
    category_id: Id | None
    reason: Short


class Inference(Write):
    observation: Short
    check: Short
    source_field: SourceField | None


class Analysis(Write):
    summary: Text
    author_benefits: list[Text] = Field(max_length=4)
    inferred_risks: list[Inference] = Field(max_length=4)
    possible_dependencies: list[Inference] = Field(max_length=4)
    missing_information: list[Short] = Field(max_length=4)
    evaluator_questions: list[Short] = Field(max_length=4)


class Insight(Write):
    kind: Literal["Recurring theme", "Shared problem", "Collaboration opportunity", "Investigation"]
    title: Short
    observation: Observation
    question: Short
    idea_ids: list[Id] = Field(min_length=1, max_length=4)

    @field_validator("idea_ids")
    @classmethod
    def distinct(cls, ids):
        if len(set(ids)) != len(ids):
            raise ValueError("Duplicate idea references")
        return ids


class PortfolioInsights(Write):
    insights: list[Insight] = Field(max_length=4)


class Evidence(Write):
    id: Id
    title: str


class SavedAI(Write):
    model: str
    created_at: str
    stale: bool
    result: Analysis | PortfolioInsights
    analyzed: int
    eligible: int
    evidence: list[Evidence]


class AIView(Write):
    result: SavedAI | None


class SuggestedCategory(Write):
    category_id: Id | None
    reason: Short
    model: str


def check_text(text):
    # Generated prose has no business metrics. The UI displays verbatim
    # author claims separately, where the original wording is preserved.
    if re.search(r"[0-9%$€£]|\b(?:dollars|percent|million|billion|thousand|double|triple)\b", text, re.I):
        raise ValueError("Unsupported figures")


def validate_evidence(value, source):
    if isinstance(value, Category):
        if value.category_id is not None and value.category_id not in {v["id"] for v in source["categories"]}:
            raise ValueError("Unknown category")
        check_text(value.reason)
    elif isinstance(value, Analysis):
        if any(quote not in source["benefits"] for quote in value.author_benefits):
            raise ValueError("Unverifiable author claim")
        check_text(value.summary)
        for item in value.inferred_risks + value.possible_dependencies:
            if item.source_field and not source.get(item.source_field):
                raise ValueError("Unknown source field")
            check_text(item.observation)
            check_text(item.check)
        for text in value.missing_information + value.evaluator_questions:
            check_text(text)
    else:
        records = {r["id"]: r for r in source["ideas"]}
        for item in value.insights:
            if not set(item.idea_ids) <= records.keys():
                raise ValueError("Unknown idea")
            if item.kind != "Investigation" and len(item.idea_ids) < 2:
                raise ValueError("Insufficient evidence")
            if item.kind in {"Collaboration opportunity", "Shared problem"} and len({
                records[i]["department"] for i in item.idea_ids
            }) < 2:
                raise ValueError("Expected cross-department evidence")
            for text in (item.title, item.observation, item.question):
                check_text(text)
                if re.search(r"\b(?:trending|growing|increasingly|accelerating)\b", text, re.I):
                    raise ValueError("Unsupported trend")
    return value
