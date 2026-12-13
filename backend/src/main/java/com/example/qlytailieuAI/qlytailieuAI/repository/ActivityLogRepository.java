package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.ActivityLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface ActivityLogRepository
        extends JpaRepository<ActivityLog, Integer> {

    // Gỡ liên kết documentShare trước khi xóa lượt chia sẻ để không vi phạm ràng buộc khóa ngoại
    @Modifying
    @Query("UPDATE ActivityLog a SET a.documentShare = null WHERE a.documentShare.id = :shareId")
    void detachDocumentShare(@Param("shareId") Integer shareId);

    // Gỡ liên kết documentVersion trước khi xóa vĩnh viễn tài liệu
    @Modifying
    @Query("UPDATE ActivityLog a SET a.documentVersion = null WHERE a.documentVersion.id IN :versionIds")
    void detachDocumentVersions(@Param("versionIds") List<Integer> versionIds);

    // Nhật ký của một người dùng
    @Query("""
        SELECT a FROM ActivityLog a
        LEFT JOIN FETCH a.user
        LEFT JOIN FETCH a.documentVersion v
        LEFT JOIN FETCH v.document
        LEFT JOIN FETCH a.documentShare
        WHERE a.user.id = :userId
        ORDER BY a.occurredAt DESC
    """)
    List<ActivityLog> findByUserId(
            @Param("userId") Integer userId
    );

    // Toàn bộ nhật ký hệ thống
    @Query("""
        SELECT a FROM ActivityLog a
        LEFT JOIN FETCH a.user
        LEFT JOIN FETCH a.documentVersion v
        LEFT JOIN FETCH v.document
        LEFT JOIN FETCH a.documentShare
        ORDER BY a.occurredAt DESC
    """)
    List<ActivityLog> findAllActivityLogs();
}