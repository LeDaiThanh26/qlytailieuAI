package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.Document;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface DocumentRepository extends JpaRepository<Document, Integer> {

    List<Document> findAllByFolder_IdOrderByUploadedAtDesc(Integer folderId);

    List<Document> findAllByFolder_IdAndDeletedFalseOrderByUploadedAtDesc(Integer folderId);

    boolean existsByFolder_Id(Integer folderId);

    List<Document> findAllByUploader_IdAndDeletedFalseOrderByUploadedAtDesc(Integer userId);

    List<Document> findAllByUploader_IdAndDeletedTrueOrderByDeletedAtDesc(Integer userId);

    List<Document> findAllByUploader_IdAndFolder_IdAndDeletedFalseOrderByUploadedAtDesc(Integer userId, Integer folderId);

    List<Document> findAllByUploader_IdAndFolderIsNullAndDeletedFalseOrderByUploadedAtDesc(Integer userId);

    Optional<Document> findByIdAndUploader_IdAndDeletedFalse(
            Integer documentId, Integer userId
    );

    Optional<Document> findByIdAndUploader_IdAndDeletedTrue(
            Integer documentId, Integer userId
    );

    Optional<Document> findByIdAndDeletedTrue(Integer documentId);

    long countByDeletedFalse();

    long countByDeletedTrue();

    long countByDeletedFalseAndStatusIgnoreCase(String status);

    @Query("""
        SELECT UPPER(COALESCE(d.documentType, 'OTHER')), COUNT(d)
        FROM Document d
        WHERE COALESCE(d.deleted, false) = false
        GROUP BY UPPER(COALESCE(d.documentType, 'OTHER'))
        ORDER BY COUNT(d) DESC
    """)
    List<Object[]> countActiveByFormat();

    @Query("""
        SELECT FUNCTION('DATE', d.uploadedAt), COUNT(d)
        FROM Document d
        WHERE d.uploadedAt >= :since
        GROUP BY FUNCTION('DATE', d.uploadedAt)
    """)
    List<Object[]> countUploadsPerDay(@Param("since") LocalDateTime since);

    boolean existsByFolder_IdAndDeletedFalse(Integer folderId);

    Optional<Document> findByIdAndDeletedFalse(Integer documentId);

    @Modifying
    @Query("DELETE FROM Document d WHERE d.id = :documentId")
    void deleteDocumentById(@Param("documentId") Integer documentId);

    /**
     * Tìm kiếm tài liệu mà người dùng có quyền truy cập:
     * - Tài liệu do người dùng tải lên.
     * - Tài liệu được người khác chia sẻ cho người dùng.
     *
     * Có hỗ trợ lọc theo:
     * - Từ khóa tên tài liệu, loại tài liệu, metadata.
     * - Thư mục.
     * - Định dạng.
     */
    @Query(
        value = """
            SELECT d.*
            FROM TaiLieu d
            WHERE COALESCE(d.DaXoa, 0) = 0
              AND (
                    d.MaNguoiTaiLen = :uid
                    OR (
                        UPPER(COALESCE(d.TrangThai, '')) NOT IN ('PENDING_REVIEW', 'REJECTED')
                        AND EXISTS (
                            SELECT 1
                            FROM ChiaSeTaiLieu s
                            WHERE s.MaTaiLieu = d.MaTaiLieu
                              AND s.MaNguoiNhan = :uid
                              AND (
                                    s.NgayHetHan IS NULL
                                    OR s.NgayHetHan > CURRENT_TIMESTAMP
                              )
                        )
                    )
              )
              AND (:folderId IS NULL OR d.MaThuMuc = :folderId)
              AND (
                    :categoryId IS NULL
                    OR EXISTS (
                        SELECT 1
                        FROM TaiLieu_DanhMuc dc
                        JOIN DanhMucTaiLieu cat ON dc.MaDanhMuc = cat.MaDanhMuc
                        WHERE dc.MaTaiLieu = d.MaTaiLieu
                          AND COALESCE(cat.TrangThai, 'ACTIVE') <> 'DELETED'
                          AND (cat.MaDanhMuc = :categoryId OR cat.MaDanhMucCha = :categoryId)
                    )
              )
              AND (
                    :format IS NULL OR :format = ''
                    OR LOWER(COALESCE(d.LoaiTaiLieu, '')) = LOWER(:format)
                    OR (:format = 'word' AND LOWER(COALESCE(d.LoaiTaiLieu, '')) IN ('doc', 'docx'))
                    OR (:format = 'excel' AND LOWER(COALESCE(d.LoaiTaiLieu, '')) IN ('xls', 'xlsx', 'csv'))
                    OR (:format = 'powerpoint' AND LOWER(COALESCE(d.LoaiTaiLieu, '')) IN ('ppt', 'pptx', 'ppsx', 'potx'))
                    OR (:format = 'image' AND LOWER(COALESCE(d.LoaiTaiLieu, '')) IN ('jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg'))
                    OR (:format = 'text' AND LOWER(COALESCE(d.LoaiTaiLieu, '')) IN ('txt', 'csv', 'md', 'json', 'xml', 'log'))
              )
              AND (
                    :q IS NULL
                    OR LOWER(COALESCE(d.TenTaiLieu, '')) LIKE LOWER(CONCAT('%', :q, '%'))
                    OR LOWER(COALESCE(d.LoaiTaiLieu, '')) LIKE LOWER(CONCAT('%', :q, '%'))
                    OR LOWER(CAST(COALESCE(d.SieuDuLieu, '') AS CHAR))
                       LIKE LOWER(CONCAT('%', :q, '%'))
              )
            ORDER BY d.NgayTaiLen DESC
            """,
        countQuery = """
            SELECT COUNT(*)
            FROM TaiLieu d
            WHERE COALESCE(d.DaXoa, 0) = 0
              AND (
                    d.MaNguoiTaiLen = :uid
                    OR (
                        UPPER(COALESCE(d.TrangThai, '')) NOT IN ('PENDING_REVIEW', 'REJECTED')
                        AND EXISTS (
                            SELECT 1
                            FROM ChiaSeTaiLieu s
                            WHERE s.MaTaiLieu = d.MaTaiLieu
                              AND s.MaNguoiNhan = :uid
                              AND (
                                    s.NgayHetHan IS NULL
                                    OR s.NgayHetHan > CURRENT_TIMESTAMP
                              )
                        )
                    )
              )
              AND (:folderId IS NULL OR d.MaThuMuc = :folderId)
              AND (
                    :categoryId IS NULL
                    OR EXISTS (
                        SELECT 1
                        FROM TaiLieu_DanhMuc dc
                        JOIN DanhMucTaiLieu cat ON dc.MaDanhMuc = cat.MaDanhMuc
                        WHERE dc.MaTaiLieu = d.MaTaiLieu
                          AND COALESCE(cat.TrangThai, 'ACTIVE') <> 'DELETED'
                          AND (cat.MaDanhMuc = :categoryId OR cat.MaDanhMucCha = :categoryId)
                    )
              )
              AND (
                    :format IS NULL OR :format = ''
                    OR LOWER(COALESCE(d.LoaiTaiLieu, '')) = LOWER(:format)
                    OR (:format = 'word' AND LOWER(COALESCE(d.LoaiTaiLieu, '')) IN ('doc', 'docx'))
                    OR (:format = 'excel' AND LOWER(COALESCE(d.LoaiTaiLieu, '')) IN ('xls', 'xlsx', 'csv'))
                    OR (:format = 'powerpoint' AND LOWER(COALESCE(d.LoaiTaiLieu, '')) IN ('ppt', 'pptx', 'ppsx', 'potx'))
                    OR (:format = 'image' AND LOWER(COALESCE(d.LoaiTaiLieu, '')) IN ('jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg'))
                    OR (:format = 'text' AND LOWER(COALESCE(d.LoaiTaiLieu, '')) IN ('txt', 'csv', 'md', 'json', 'xml', 'log'))
              )
              AND (
                    :q IS NULL
                    OR LOWER(COALESCE(d.TenTaiLieu, '')) LIKE LOWER(CONCAT('%', :q, '%'))
                    OR LOWER(COALESCE(d.LoaiTaiLieu, '')) LIKE LOWER(CONCAT('%', :q, '%'))
                    OR LOWER(CAST(COALESCE(d.SieuDuLieu, '') AS CHAR))
                       LIKE LOWER(CONCAT('%', :q, '%'))
              )
            """,
        nativeQuery = true
    )
    Page<Document> searchAccessible(
            @Param("uid") Integer userId,
            @Param("q") String keyword,
            @Param("folderId") Integer folderId,
            @Param("format") String format,
            @Param("categoryId") Integer categoryId,
            Pageable pageable
    );

    /**
     * Lấy danh sách ID tài liệu người dùng có quyền truy cập.
     * Dùng để giới hạn phạm vi tìm kiếm ngữ nghĩa bằng AI.
     */
    @Query(
        value = """
            SELECT d.MaTaiLieu
            FROM TaiLieu d
            WHERE COALESCE(d.DaXoa, 0) = 0
              AND COALESCE(d.TrangThai, '') = 'ACTIVE'
              AND (
                    d.MaNguoiTaiLen = :uid
                    OR (
                        UPPER(COALESCE(d.TrangThai, '')) NOT IN ('PENDING_REVIEW', 'REJECTED')
                        AND EXISTS (
                            SELECT 1
                            FROM ChiaSeTaiLieu s
                            WHERE s.MaTaiLieu = d.MaTaiLieu
                              AND s.MaNguoiNhan = :uid
                              AND (
                                    s.NgayHetHan IS NULL
                                    OR s.NgayHetHan > CURRENT_TIMESTAMP
                              )
                        )
                    )
              )
            """,
        nativeQuery = true
    )
    List<Integer> findAccessibleIds(@Param("uid") Integer userId);
}
