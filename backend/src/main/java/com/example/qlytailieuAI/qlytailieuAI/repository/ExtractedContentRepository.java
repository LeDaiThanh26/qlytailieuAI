package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.ExtractedContent;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ExtractedContentRepository extends JpaRepository<ExtractedContent, Integer> {

    Optional<ExtractedContent> findTopByDocumentVersion_IdOrderByCreatedAtDesc(Integer documentVersionId);

    List<ExtractedContent> findAllByDocumentVersion_IdIn(List<Integer> versionIds);

    @Query("SELECT ec.id FROM ExtractedContent ec WHERE ec.documentVersion.id IN :versionIds")
    List<Integer> findIdsByDocumentVersionIds(@Param("versionIds") List<Integer> versionIds);

    @Modifying
    @Query("DELETE FROM ExtractedContent ec WHERE ec.documentVersion.id IN :versionIds")
    void deleteByDocumentVersionIds(@Param("versionIds") List<Integer> versionIds);
}