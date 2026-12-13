package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentReview;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface DocumentReviewRepository
        extends JpaRepository<DocumentReview, Integer> {

    // Danh sách tài liệu đang chờ admin kiểm duyệt
    @Query("""
        SELECT r FROM DocumentReview r
        JOIN FETCH r.documentVersion v
        JOIN FETCH v.document d
        LEFT JOIN FETCH d.uploader
        LEFT JOIN FETCH r.reviewer
        WHERE r.reviewResult = 'PENDING'
        ORDER BY r.id DESC
    """)
    List<DocumentReview> findPendingReviews();

    // Lọc tài liệu kiểm duyệt theo trạng thái
    @Query("""
        SELECT r FROM DocumentReview r
        JOIN FETCH r.documentVersion v
        JOIN FETCH v.document d
        LEFT JOIN FETCH d.uploader
        LEFT JOIN FETCH r.reviewer
        WHERE r.reviewResult = :status
        ORDER BY r.id DESC
    """)
    List<DocumentReview> findReviewsByStatus(@Param("status") String status);

    // Lấy tất cả lịch sử kiểm duyệt
    @Query("""
        SELECT r FROM DocumentReview r
        JOIN FETCH r.documentVersion v
        JOIN FETCH v.document d
        LEFT JOIN FETCH d.uploader
        LEFT JOIN FETCH r.reviewer
        ORDER BY r.id DESC
    """)
    List<DocumentReview> findAllReviews();

    // Lấy chi tiết một bản ghi kiểm duyệt
    @Query("""
        SELECT r FROM DocumentReview r
        JOIN FETCH r.documentVersion v
        JOIN FETCH v.document d
        LEFT JOIN FETCH d.uploader
        LEFT JOIN FETCH r.reviewer
        WHERE r.id = :reviewId
    """)
    Optional<DocumentReview> findReviewDetail(
            @Param("reviewId") Integer reviewId
    );

    // Lấy lịch sử kiểm duyệt của tất cả phiên bản thuộc một tài liệu
    @Query("""
        SELECT r FROM DocumentReview r
        JOIN FETCH r.documentVersion v
        JOIN FETCH v.document d
        LEFT JOIN FETCH d.uploader
        LEFT JOIN FETCH r.reviewer
        WHERE v.document.id = :documentId
        ORDER BY r.id DESC
    """)
    List<DocumentReview> findReviewHistory(
            @Param("documentId") Integer documentId
    );

    // Kiểm tra bản ghi kiểm duyệt đã tồn tại cho phiên bản chưa
    Optional<DocumentReview> findByDocumentVersion_Id(Integer versionId);

    @Modifying
    @Query("DELETE FROM DocumentReview dr WHERE dr.documentVersion.id IN :versionIds")
    void deleteByVersionIds(@Param("versionIds") List<Integer> versionIds);
}