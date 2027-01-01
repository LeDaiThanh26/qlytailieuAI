package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.TextChunk;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface TextChunkRepository extends JpaRepository<TextChunk, Integer> {

    List<TextChunk> findByExtractedContent_IdOrderBySequenceNumberAsc(Integer extractedContentId);

    List<TextChunk> findAllByExtractedContent_IdIn(List<Integer> extractedContentIds);

    @Query("SELECT tc.id FROM TextChunk tc WHERE tc.extractedContent.id IN :extractedContentIds")
    List<Integer> findIdsByExtractedContentIds(@Param("extractedContentIds") List<Integer> extractedContentIds);

    @Modifying
    @Query("DELETE FROM TextChunk tc WHERE tc.extractedContent.id IN :extractedContentIds")
    void deleteByExtractedContentIds(@Param("extractedContentIds") List<Integer> extractedContentIds);

    @Query("""
        SELECT tc.id AS chunkId,
               d.id AS documentId,
               d.title AS documentTitle,
               dv.id AS versionId,
               tc.sequenceNumber AS sequenceNumber,
               tc.content AS content,
               tc.metadata AS metadata
        FROM TextChunk tc
        JOIN tc.extractedContent ec
        JOIN ec.documentVersion dv
        JOIN dv.document d
        WHERE d.id IN :documentIds
          AND COALESCE(d.deleted, false) = false
          AND dv.isCurrent = true
        ORDER BY d.id ASC, tc.sequenceNumber ASC
    """)
    List<ActiveChunkProjection> findActiveChunkProjectionsByDocumentIds(@Param("documentIds") List<Integer> documentIds);

    interface ActiveChunkProjection {
        Integer getChunkId();
        Integer getDocumentId();
        String getDocumentTitle();
        Integer getVersionId();
        Integer getSequenceNumber();
        String getContent();
        String getMetadata();
    }

    @Query("""
        SELECT tc FROM TextChunk tc
        JOIN FETCH tc.extractedContent ec
        JOIN FETCH ec.documentVersion dv
        JOIN FETCH dv.document d
        WHERE d.id IN :documentIds
          AND COALESCE(d.deleted, false) = false
          AND dv.isCurrent = true
        ORDER BY d.id ASC, tc.sequenceNumber ASC
    """)
    List<TextChunk> findActiveChunksByDocumentIds(@Param("documentIds") List<Integer> documentIds);
}