package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.UserNotification;
import com.example.qlytailieuAI.qlytailieuAI.entity.UserNotificationId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface UserNotificationRepository
        extends JpaRepository<UserNotification, UserNotificationId> {

    // Danh sách thông báo của người dùng
    @Query("""
        SELECT un FROM UserNotification un
        JOIN FETCH un.notification n
        WHERE un.user.id = :userId
        AND n.status = 'ACTIVE'
        AND (n.startDate IS NULL OR n.startDate <= CURRENT_TIMESTAMP)
        AND (n.endDate IS NULL OR n.endDate >= CURRENT_TIMESTAMP)
        ORDER BY n.createdAt DESC
    """)
    List<UserNotification> findNotificationsByUserId(
            @Param("userId") Integer userId
    );

    // Tìm thông báo thuộc về người dùng
    Optional<UserNotification> findByUser_IdAndNotification_Id(
            Integer userId,
            Integer notificationId
    );

    // Danh sách thông báo chưa đọc
    @Query("""
        SELECT un FROM UserNotification un
        WHERE un.user.id = :userId
        AND (un.isRead = false OR un.isRead IS NULL)
    """)
    List<UserNotification> findUnreadByUserId(
            @Param("userId") Integer userId
    );
}