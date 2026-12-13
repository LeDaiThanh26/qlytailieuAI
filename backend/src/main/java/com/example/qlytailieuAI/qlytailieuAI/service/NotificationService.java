package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.CreateNotificationRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.NotificationResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.Notification;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.entity.UserNotification;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.repository.NotificationRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.UserNotificationRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class NotificationService {

    private final NotificationRepository notificationRepository;
    private final UserNotificationRepository userNotificationRepository;
    private final UserRepository userRepository;
    private final CurrentUserService currentUserService;

    // 1. GET /api/v1/notifications
    @Transactional
    public List<NotificationResponse> getMyNotifications() {

        User currentUser = currentUserService.getCurrentUser();

        List<UserNotification> list = userNotificationRepository
                .findNotificationsByUserId(currentUser.getId());

        if (list.isEmpty()) {
            initWelcomeNotifications(currentUser);
            list = userNotificationRepository.findNotificationsByUserId(currentUser.getId());
        }

        return list.stream()
                .map(this::mapToResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public long getUnreadCount() {
        User currentUser = currentUserService.getCurrentUser();
        return userNotificationRepository.findUnreadByUserId(currentUser.getId()).size();
    }

    @Transactional
    public void sendNotificationToUser(
            User recipient,
            User sender,
            String title,
            String content
    ) {
        if (recipient == null) return;

        LocalDateTime now = LocalDateTime.now();

        Notification notification = Notification.builder()
                .title(title)
                .content(content)
                .createdByUserId(sender != null ? sender.getId() : null)
                .status("ACTIVE")
                .createdAt(now)
                .updatedAt(now)
                .build();

        notification = notificationRepository.save(notification);

        UserNotification userNotification = UserNotification.builder()
                .user(recipient)
                .notification(notification)
                .isRead(false)
                .build();

        userNotificationRepository.save(userNotification);
    }

    private void initWelcomeNotifications(User user) {
        try {
            sendNotificationToUser(
                    user,
                    null,
                    "Chào mừng bạn đến với DocAI",
                    "Hệ thống quản lý tài liệu thông minh tích hợp AI đã sẵn sàng phục vụ bạn."
            );
            sendNotificationToUser(
                    user,
                    null,
                    "Khám phá tính năng",
                    "Bạn có thể tải lên tài liệu (PDF, Word, Ảnh), chia sẻ với đồng nghiệp và hỏi AI về tài liệu."
            );
        } catch (Exception ignored) {
        }
    }

    // 2. PATCH /api/v1/notifications/{notificationId}/read
    @Transactional
    public void markAsRead(Integer notificationId) {

        User currentUser = currentUserService.getCurrentUser();

        UserNotification userNotification =
                userNotificationRepository
                        .findByUser_IdAndNotification_Id(
                                currentUser.getId(),
                                notificationId
                        )
                        .orElseThrow(() ->
                                new AppException(
                                        ErrorCode.NOTIFICATION_NOT_EXISTED
                                )
                        );

        if (!Boolean.TRUE.equals(userNotification.getIsRead())) {
            userNotification.setIsRead(true);
            userNotification.setReadAt(LocalDateTime.now());

            userNotificationRepository.save(userNotification);
        }
    }

    // 3. PATCH /api/v1/notifications/read-all
    @Transactional
    public void markAllAsRead() {

        User currentUser = currentUserService.getCurrentUser();

        List<UserNotification> unreadNotifications =
                userNotificationRepository.findUnreadByUserId(
                        currentUser.getId()
                );

        LocalDateTime now = LocalDateTime.now();

        unreadNotifications.forEach(notification -> {
            notification.setIsRead(true);
            notification.setReadAt(now);
        });

        userNotificationRepository.saveAll(unreadNotifications);
    }

    // 4. POST /api/v1/admin/notifications
    @Transactional
    public NotificationResponse createNotification(
            CreateNotificationRequest request
    ) {

        validateNotificationDates(request);

        User admin = currentUserService.getCurrentUser();

        LocalDateTime now = LocalDateTime.now();

        Notification notification = Notification.builder()
                .createdByUserId(admin.getId())
                .title(request.getTitle())
                .content(request.getContent())
                .startDate(request.getStartDate())
                .endDate(request.getEndDate())
                .status("ACTIVE")
                .createdAt(now)
                .updatedAt(now)
                .build();

        Notification savedNotification =
                notificationRepository.save(notification);

        // Tạo bản ghi UserNotification cho từng người dùng
        List<UserNotification> userNotifications =
                userRepository.findAll()
                        .stream()
                        .map(user -> UserNotification.builder()
                                .user(user)
                                .notification(savedNotification)
                                .isRead(false)
                                .build())
                        .toList();

        userNotificationRepository.saveAll(userNotifications);

        return NotificationResponse.builder()
                .notificationId(savedNotification.getId())
                .title(savedNotification.getTitle())
                .content(savedNotification.getContent())
                .startDate(savedNotification.getStartDate())
                .endDate(savedNotification.getEndDate())
                .status(savedNotification.getStatus())
                .createdAt(savedNotification.getCreatedAt())
                .isRead(false)
                .build();
    }

    // Kiểm tra thời gian thông báo
    private void validateNotificationDates(
            CreateNotificationRequest request
    ) {

        if (request.getStartDate() != null
                && request.getEndDate() != null
                && request.getEndDate().isBefore(request.getStartDate())) {

            throw new AppException(ErrorCode.INVALID_REQUEST);
        }
    }

    // Mapping Entity sang Response
    private NotificationResponse mapToResponse(
            UserNotification userNotification
    ) {

        Notification notification = userNotification.getNotification();

        return NotificationResponse.builder()
                .notificationId(notification.getId())
                .title(notification.getTitle())
                .content(notification.getContent())
                .startDate(notification.getStartDate())
                .endDate(notification.getEndDate())
                .status(notification.getStatus())
                .createdAt(notification.getCreatedAt())
                .isRead(userNotification.getIsRead())
                .readAt(userNotification.getReadAt())
                .build();
    }
}