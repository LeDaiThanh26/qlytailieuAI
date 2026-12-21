import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import GEMINI_API_KEY, GEMINI_API_KEYS
from app.schemas import (
    AiProcessingRequest,
    AiProcessingResponse,
    AiSemanticSearchRequest,
    AiSemanticSearchResponse,
    AiRagRequest,
    AiRagResponse,
    AiPreviewRequest,
    AiSummaryRequest,
    AiSummaryResponse,
    AiCompareRequest,
    AiCompareResponse,
    AiCopilotRequest,
    AiCopilotResponse,
    AiKnowledgeGraphRequest,
    AiKnowledgeGraphResponse,
    AiMindMapRequest,
    AiMindMapResponse,
    AiCrossSearchRequest,
    AiCrossSearchResponse,
    AiCheckDuplicateRequest,
    AiCheckDuplicateResponse,
    AiVersionDiffRequest,
    AiVersionDiffResponse,
)
from app.services.deps import searcher
from app.services.gemini_pool import get_gemini_pool
from app.services.document_processing_service import (
    process_document as process_document_service,
    convert_preview_pdf as convert_preview_pdf_service,
)
from app.services.rag_service import (
    ask_question as ask_question_service,
    ask_question_stream as ask_question_stream_service,
)
from app.services.intelligence_service import (
    summarize_document as summarize_document_service,
    compare_documents as compare_documents_service,
    reading_copilot as reading_copilot_service,
    build_knowledge_graph as build_knowledge_graph_service,
    build_mind_map as build_mind_map_service,
    cross_search_documents as cross_search_documents_service,
    check_duplicate_content as check_duplicate_content_service,
    diff_document_versions as diff_document_versions_service,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Document AI Service",
    description="Microservice xử lý trích xuất văn bản, kiểm duyệt nội dung tự động và RAG/Semantic Search",
    version="1.0.0",
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def root():
    return {
        "service": "Document AI Service",
        "status": "RUNNING",
        "geminiConfigured": bool(GEMINI_API_KEY),
        "geminiKeys": len(GEMINI_API_KEYS),
    }

def _vector_store_info():
    try:
        return searcher.vector_store.info()
    except Exception as e:
        return {"backend": getattr(searcher.vector_store, "backend", "unknown"), "error": str(e)[:200]}


@app.get("/health")
def health():
    pool = get_gemini_pool()
    return {
        "status": "UP",
        "geminiKeys": pool.key_count if pool else 0,
        "geminiPool": pool.status() if pool else [],
        "vectorStore": _vector_store_info(),
    }


@app.delete("/ai/vectors/document/{document_id}")
def delete_document_vectors(document_id: int):
    try:
        searcher.vector_store.delete_by_document(document_id)
        return {"status": "ok", "documentId": document_id}
    except Exception as e:
        logger.warning(f"Lỗi xóa vector của documentId={document_id}: {e}")
        return {"status": "error", "documentId": document_id, "detail": str(e)[:200]}

@app.post("/ai/processing/process", response_model=AiProcessingResponse)
def process_document(request: AiProcessingRequest):
    return process_document_service(request)

@app.post("/ai/search/semantic", response_model=AiSemanticSearchResponse)
def semantic_search(request: AiSemanticSearchRequest):
    candidates_count = len(request.chunks or [])
    logger.info(f"Yêu cầu tìm kiếm ngữ nghĩa: query='{request.query}', candidate chunks={candidates_count}, topK={request.topK}")
    try:
        results = searcher.search(
            query=request.query,
            candidates=request.chunks or [],
            top_k=request.topK or 10
        )
        return AiSemanticSearchResponse(results=results)
    except Exception as e:
        logger.error(f"Lỗi khi tìm kiếm ngữ nghĩa: {e}")
        return AiSemanticSearchResponse(results=[])

@app.post("/ai/rag/ask", response_model=AiRagResponse)
def ask_question(request: AiRagRequest):
    return ask_question_service(request)

@app.post("/ai/rag/ask/stream")
def ask_question_stream(request: AiRagRequest):
    return ask_question_stream_service(request)

@app.post("/ai/preview/pdf")
def convert_preview_pdf(request: AiPreviewRequest):
    return convert_preview_pdf_service(request)

@app.post("/ai/processing/summarize", response_model=AiSummaryResponse)
def summarize_document(request: AiSummaryRequest):
    return summarize_document_service(request)

@app.post("/ai/processing/compare", response_model=AiCompareResponse)
def compare_documents(request: AiCompareRequest):
    return compare_documents_service(request)

@app.post("/ai/processing/copilot", response_model=AiCopilotResponse)
def reading_copilot(request: AiCopilotRequest):
    return reading_copilot_service(request)

@app.post("/ai/processing/knowledge-graph", response_model=AiKnowledgeGraphResponse)
def build_knowledge_graph(request: AiKnowledgeGraphRequest):
    return build_knowledge_graph_service(request)

@app.post("/ai/processing/mind-map", response_model=AiMindMapResponse)
def build_mind_map(request: AiMindMapRequest):
    return build_mind_map_service(request)

@app.post("/ai/processing/cross-search", response_model=AiCrossSearchResponse)
def cross_search_documents(request: AiCrossSearchRequest):
    return cross_search_documents_service(request)

@app.post("/ai/processing/check-duplicate", response_model=AiCheckDuplicateResponse)
def check_duplicate_content(request: AiCheckDuplicateRequest):
    return check_duplicate_content_service(request)

@app.post("/ai/processing/version-diff", response_model=AiVersionDiffResponse)
def diff_document_versions(request: AiVersionDiffRequest):
    return diff_document_versions_service(request)
