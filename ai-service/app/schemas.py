from typing import List, Optional
from pydantic import BaseModel, Field

# ==========================================
# 1. Processing Schemas
# ==========================================
class AiCategoryCandidate(BaseModel):
    id: int
    name: str
    description: Optional[str] = None


class AiProcessingRequest(BaseModel):
    taskId: Optional[int] = None
    documentId: int
    documentVersionId: int
    originalFilename: str
    storagePath: str
    fileSize: Optional[int] = None
    availableCategories: Optional[List[AiCategoryCandidate]] = Field(default_factory=list)

class AiTextChunkResponse(BaseModel):
    sequenceNumber: int
    content: str
    vectorId: Optional[str] = None
    metadata: Optional[str] = None

class AiProcessingResponse(BaseModel):
    extractionMethod: str
    language: str = "vi"
    extractedText: str
    chunks: List[AiTextChunkResponse] = Field(default_factory=list)
    # Các trường mở rộng phục vụ kiểm duyệt tự động
    isAppropriate: bool = True
    confidenceScore: float = 1.0
    autoReviewResult: str = "APPROVED"
    reviewReason: Optional[str] = None
    suggestedCategoryIds: List[int] = Field(default_factory=list)
    categoryClassificationAvailable: bool = True

# ==========================================
# 2. Semantic Search Schemas
# ==========================================
class AiChunkCandidate(BaseModel):
    chunkId: int
    documentId: int
    documentTitle: Optional[str] = "Tài liệu"
    versionId: Optional[int] = 1
    sequenceNumber: Optional[int] = 1
    content: str
    page: Optional[int] = 1

class AiSemanticSearchRequest(BaseModel):
    query: str
    documentIds: Optional[List[int]] = None
    chunks: Optional[List[AiChunkCandidate]] = Field(default_factory=list)
    topK: Optional[int] = 10

class AiSemanticSearchResult(BaseModel):
    documentId: Optional[int] = None
    documentTitle: Optional[str] = "Tài liệu"
    versionId: Optional[int] = None
    chunkId: Optional[int] = None
    content: str
    score: float = 1.0
    page: Optional[int] = 1

class AiSemanticSearchResponse(BaseModel):
    results: List[AiSemanticSearchResult] = Field(default_factory=list)

# ==========================================
# 3. RAG Q&A Schemas
# ==========================================
class AiChatTurn(BaseModel):
    role: str
    content: str


class AiRagSourceResponse(BaseModel):
    chunkId: Optional[int] = None
    documentId: Optional[int] = None
    documentTitle: Optional[str] = "Tài liệu"
    page: Optional[int] = 1
    score: Optional[float] = 1.0
    snippet: Optional[str] = None

class AiRagRequest(BaseModel):
    question: str
    documentIds: Optional[List[int]] = None
    chunks: Optional[List[AiChunkCandidate]] = Field(default_factory=list)
    history: Optional[List[AiChatTurn]] = Field(default_factory=list)
    topK: Optional[int] = 5

class AiRagResponse(BaseModel):
    answer: str
    sources: List[AiRagSourceResponse] = Field(default_factory=list)


class AiPreviewRequest(BaseModel):
    storagePath: str


class AiSummaryRequest(BaseModel):
    documentId: Optional[int] = None
    title: Optional[str] = "Tài liệu"
    content: str


class AiSummaryResponse(BaseModel):
    summary: str
    keyPoints: List[str] = Field(default_factory=list)
    suggestedQuestions: List[str] = Field(default_factory=list)


class AiCompareDocInput(BaseModel):
    documentId: Optional[int] = None
    title: Optional[str] = "Tài liệu"
    content: str


class AiCompareRequest(BaseModel):
    docA: AiCompareDocInput
    docB: AiCompareDocInput
    focus: Optional[str] = None


class AiCompareCriterion(BaseModel):
    criterion: str
    docAValue: str
    docBValue: str
    difference: str
    status: str = "DIFF"  # SAME | DIFF | ONLY_A | ONLY_B


class AiCompareResponse(BaseModel):
    overview: str
    similarities: List[str] = Field(default_factory=list)
    keyDifferences: List[str] = Field(default_factory=list)
    criteriaTable: List[AiCompareCriterion] = Field(default_factory=list)
    recommendation: str = ""


class AiCopilotRequest(BaseModel):
    documentId: Optional[int] = None
    title: Optional[str] = "Tài liệu"
    selectedText: str
    documentContent: Optional[str] = None
    action: str = "EXPLAIN"  # EXPLAIN | TRANSLATE | ASK
    question: Optional[str] = None
    targetLang: Optional[str] = "auto"  # auto | vi | en | ja
    history: Optional[List[AiChatTurn]] = Field(default_factory=list)


class AiCopilotResponse(BaseModel):
    answer: str
    detectedLanguage: Optional[str] = None
    targetLanguage: Optional[str] = None
    suggestedFollowUps: List[str] = Field(default_factory=list)


# ==========================================
# 4. Knowledge Graph & Mind Map Schemas
# ==========================================
class AiGraphDocInput(BaseModel):
    documentId: int
    title: str
    format: Optional[str] = None
    categories: List[str] = Field(default_factory=list)
    summary: Optional[str] = None
    excerpt: Optional[str] = None


class AiKnowledgeGraphRequest(BaseModel):
    documents: List[AiGraphDocInput] = Field(default_factory=list)


class AiGraphCluster(BaseModel):
    id: str
    label: str
    color: str = "#4f46e5"
    documentIds: List[int] = Field(default_factory=list)


class AiGraphConcept(BaseModel):
    id: str
    label: str
    type: str = "CONCEPT"  # CONCEPT | TECHNOLOGY | ENTITY | POLICY | METRIC
    description: str = ""
    importance: int = 3
    documentIds: List[int] = Field(default_factory=list)


class AiGraphRelation(BaseModel):
    sourceDocId: int
    targetDocId: int
    label: str
    strength: int = 2


class AiKnowledgeGraphResponse(BaseModel):
    overview: str
    clusters: List[AiGraphCluster] = Field(default_factory=list)
    concepts: List[AiGraphConcept] = Field(default_factory=list)
    relations: List[AiGraphRelation] = Field(default_factory=list)


class AiMindMapRequest(BaseModel):
    documentId: Optional[int] = None
    title: Optional[str] = "Tài liệu"
    content: str


class AiMindMapNode(BaseModel):
    id: str
    label: str
    summary: str = ""
    pageHint: Optional[int] = None
    children: List["AiMindMapNode"] = Field(default_factory=list)


AiMindMapNode.model_rebuild()


class AiMindMapResponse(BaseModel):
    root: AiMindMapNode


# ==========================================
# 5. Cross-Document Search Schemas
# ==========================================
class AiCrossSearchRequest(BaseModel):
    sourceDocumentId: Optional[int] = None
    sourceTitle: Optional[str] = "Tài liệu"
    selectedText: str
    surroundingContext: Optional[str] = None
    chunks: List[AiChunkCandidate] = Field(default_factory=list)
    topK: Optional[int] = 6


class AiCrossSearchMatch(BaseModel):
    chunkId: Optional[int] = None
    documentId: int
    documentTitle: str
    versionId: Optional[int] = None
    page: int = 1
    snippet: str
    score: float
    reason: str


class AiCrossSearchResponse(BaseModel):
    summary: str
    matches: List[AiCrossSearchMatch] = Field(default_factory=list)


# ==========================================
# 6. Duplicate Content Check Schemas
# ==========================================
class AiCheckDuplicateRequest(BaseModel):
    storagePath: str
    originalFilename: Optional[str] = ""
    chunks: List[AiChunkCandidate] = Field(default_factory=list)


class AiCheckDuplicateResponse(BaseModel):
    isSimilar: bool = False
    similarity: float = 0.0
    matchedDocumentId: Optional[int] = None
    matchedDocumentTitle: Optional[str] = None
    matchedSnippet: Optional[str] = None


# ==========================================
# 7. Version Diff & AI Changelog Schemas
# ==========================================
class AiVersionSide(BaseModel):
    versionId: int
    versionNumber: int
    fileName: Optional[str] = ""
    storagePath: Optional[str] = None
    content: Optional[str] = None


class AiVersionDiffRequest(BaseModel):
    documentTitle: Optional[str] = "Tài liệu"
    oldVersion: AiVersionSide
    newVersion: AiVersionSide


class AiDiffLine(BaseModel):
    op: str  # equal | add | remove | skip
    oldLine: Optional[int] = None
    newLine: Optional[int] = None
    text: str


class AiVersionDiffStats(BaseModel):
    addedLines: int = 0
    removedLines: int = 0
    unchangedLines: int = 0
    similarityPercent: int = 100


class AiVersionDiffResponse(BaseModel):
    changelogSummary: str
    keyChanges: List[str] = Field(default_factory=list)
    impactLevel: str = "MINOR"  # NONE | MINOR | MODERATE | MAJOR
    oldTextLength: int = 0
    newTextLength: int = 0
    stats: AiVersionDiffStats
    diffLines: List[AiDiffLine] = Field(default_factory=list)
