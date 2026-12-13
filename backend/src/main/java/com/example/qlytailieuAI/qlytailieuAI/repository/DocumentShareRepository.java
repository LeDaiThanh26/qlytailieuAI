package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentShare;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface DocumentShareRepository
        extends JpaRepository<DocumentShare, Integer> {

    // Kiểm tra người dùng có lượt chia sẻ còn hiệu lực không.
    @Query("""
        SELECT CASE WHEN COUNT(s) > 0 THEN true ELSE false END
        FROM DocumentShare s
        WHERE s.document.id = :docId
          AND s.sharedToUser.id = :uid
          AND (s.expiresAt IS NULL OR s.expiresAt > :now)
    """)
    boolean hasActiveShare(
            @Param("docId") Integer documentId,
            @Param("uid") Integer userId,
            @Param("now") LocalDateTime now
    );

    // Lấy lượt chia sẻ còn hiệu lực của người dùng đối với tài liệu.
    @Query("""
        SELECT s
        FROM DocumentShare s
        WHERE s.document.id = :docId
          AND s.sharedToUser.id = :uid
          AND (s.expiresAt IS NULL OR s.expiresAt > :now)
        ORDER BY s.createdAt DESC
    """)
    List<DocumentShare> findActiveShares(
            @Param("docId") Integer documentId,
            @Param("uid") Integer userId,
            @Param("now") LocalDateTime now
    );

    // Danh sách lượt chia sẻ của một tài liệu.
    List<DocumentShare> findAllByDocument_IdOrderByCreatedAtDesc(
            Integer documentId
    );

    @Query("SELECT ds.id FROM DocumentShare ds WHERE ds.document.id = :documentId")
    List<Integer> findIdsByDocumentId(@Param("documentId") Integer documentId);

    // Tìm lượt chia sẻ thuộc người tạo.
    Optional<DocumentShare> findByIdAndSharedByUser_Id(
            Integer shareId,
            Integer userId
    );

    // Tìm lượt chia sẻ theo token.
    Optional<DocumentShare> findByShareToken(String shareToken);

    // Tìm lượt chia sẻ đã có cho một người dùng (để cập nhật, tránh trùng lặp)
    Optional<DocumentShare> findFirstByDocument_IdAndSharedToUser_IdOrderByCreatedAtDesc(
            Integer documentId,
            Integer userId
    );

    // Tìm liên kết chia sẻ công khai đã có (để cập nhật, tránh trùng lặp)
    Optional<DocumentShare> findFirstByDocument_IdAndSharedToUserIsNullOrderByCreatedAtDesc(
            Integer documentId
    );

    // Danh sách tài liệu được chia sẻ trực tiếp cho người dùng.
    @Query("""
        SELECT s
        FROM DocumentShare s
        WHERE s.sharedToUser.id = :userId
          AND (s.expiresAt IS NULL OR s.expiresAt > :now)
          AND COALESCE(s.document.deleted, false) = false
          AND UPPER(COALESCE(s.document.status, '')) NOT IN ('PENDING_REVIEW', 'REJECTED')
        ORDER BY s.createdAt DESC
    """)
    List<DocumentShare> findActiveSharesForUser(
            @Param("userId") Integer userId,
            @Param("now") LocalDateTime now
    );

    @Modifying
    @Query("DELETE FROM DocumentShare ds WHERE ds.document.id = :documentId")
    void deleteByDocumentId(@Param("documentId") Integer documentId);

    @Query("SELECT COUNT(ds) FROM DocumentShare ds WHERE COALESCE(ds.document.deleted, false) = false AND (ds.expiresAt IS NULL OR ds.expiresAt > :now)")
    long countActiveShares(@Param("now") LocalDateTime now);
}