package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentCategory;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentCategoryId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface DocumentCategoryRepository
        extends JpaRepository<DocumentCategory, DocumentCategoryId> {

    List<DocumentCategory> findAllByDocument_IdOrderByCategory_NameAsc(
            Integer documentId
    );

    List<DocumentCategory> findAllByDocument_IdIn(List<Integer> documentIds);

    @Query("""
        SELECT dc FROM DocumentCategory dc
        JOIN FETCH dc.category c
        WHERE dc.document.id IN :documentIds
          AND (c.status IS NULL OR UPPER(c.status) <> 'DELETED')
        ORDER BY c.name ASC
    """)
    List<DocumentCategory> findAllActiveWithCategoryByDocumentIds(@Param("documentIds") List<Integer> documentIds);

    long countByCategory_IdAndDocument_DeletedFalse(Integer categoryId);

    @Query("""
        SELECT dc.category.id, COUNT(DISTINCT dc.document.id)
        FROM DocumentCategory dc
        JOIN dc.document d
        WHERE COALESCE(d.deleted, false) = false
          AND d.uploader.id = :userId
        GROUP BY dc.category.id
    """)
    List<Object[]> countAccessibleDocumentsPerCategory(@Param("userId") Integer userId);

    @Query("""
        SELECT COUNT(DISTINCT dc.document.id)
        FROM DocumentCategory dc
        JOIN dc.document d
        WHERE dc.category.id = :categoryId
          AND COALESCE(d.deleted, false) = false
          AND d.uploader.id = :userId
    """)
    long countAccessibleByCategoryIdAndUserId(
            @Param("categoryId") Integer categoryId,
            @Param("userId") Integer userId
    );

    boolean existsByCategory_Id(Integer categoryId);

    void deleteAllByDocument_Id(Integer documentId);

    @Modifying
    @Query("DELETE FROM DocumentCategory dc WHERE dc.document.id = :documentId")
    void deleteByDocumentId(@Param("documentId") Integer documentId);

    @Modifying
    @Query("DELETE FROM DocumentCategory dc WHERE dc.category.id = :categoryId")
    void deleteByCategoryId(@Param("categoryId") Integer categoryId);

    @Query("""
        SELECT c.name, COUNT(DISTINCT dc.document.id)
        FROM DocumentCategory dc
        JOIN dc.category c
        JOIN dc.document d
        WHERE COALESCE(d.deleted, false) = false
          AND COALESCE(c.status, 'ACTIVE') <> 'DELETED'
        GROUP BY c.id, c.name
        ORDER BY COUNT(DISTINCT dc.document.id) DESC
    """)
    List<Object[]> countDocumentsPerCategory();
}