package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentStar;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.Set;

public interface DocumentStarRepository extends JpaRepository<DocumentStar, Integer> {

    Optional<DocumentStar> findByDocument_IdAndUser_Id(Integer documentId, Integer userId);

    boolean existsByDocument_IdAndUser_Id(Integer documentId, Integer userId);

    @Query("SELECT ds.document.id FROM DocumentStar ds WHERE ds.user.id = :userId")
    Set<Integer> findStarredDocumentIdsByUserId(@Param("userId") Integer userId);

    @Query("""
        SELECT ds FROM DocumentStar ds
        JOIN FETCH ds.document d
        WHERE ds.user.id = :userId
          AND COALESCE(d.deleted, false) = false
        ORDER BY ds.createdAt DESC
    """)
    List<DocumentStar> findAllActiveByUserId(@Param("userId") Integer userId);

    @Modifying
    @Query("DELETE FROM DocumentStar ds WHERE ds.document.id = :documentId")
    void deleteByDocumentId(@Param("documentId") Integer documentId);
}
