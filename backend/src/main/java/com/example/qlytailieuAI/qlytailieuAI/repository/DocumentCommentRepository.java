package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentComment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface DocumentCommentRepository extends JpaRepository<DocumentComment, Integer> {

    @Query("""
        SELECT dc FROM DocumentComment dc
        JOIN FETCH dc.user u
        WHERE dc.document.id = :documentId
        ORDER BY dc.createdAt DESC
    """)
    List<DocumentComment> findAllWithUserByDocumentId(@Param("documentId") Integer documentId);

    long countByDocument_Id(Integer documentId);

    @Modifying
    @Query("DELETE FROM DocumentComment dc WHERE dc.document.id = :documentId")
    void deleteByDocumentId(@Param("documentId") Integer documentId);
}
