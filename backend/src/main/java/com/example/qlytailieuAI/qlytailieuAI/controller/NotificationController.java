package com.example.qlytailieuAI.qlytailieuAI.controller;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.ApiResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.CreateNotificationRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.NotificationResponse;
import com.example.qlytailieuAI.qlytailieuAI.service.NotificationService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;

    @GetMapping("/notifications")
    public ApiResponse<List<NotificationResponse>> getMyNotifications() {

        return ApiResponse.<List<NotificationResponse>>builder()
                .message("Get notifications successfully")
                .data(notificationService.getMyNotifications())
                .build();
    }

    @GetMapping("/notifications/unread-count")
    public ApiResponse<Long> getUnreadCount() {

        return ApiResponse.<Long>builder()
                .message("Get unread notifications count successfully")
                .data(notificationService.getUnreadCount())
                .build();
    }

    @PatchMapping("/notifications/{notificationId}/read")
    public ApiResponse<Void> markAsRead(
            @PathVariable Integer notificationId
    ) {

        notificationService.markAsRead(notificationId);

        return ApiResponse.<Void>builder()
                .message("Mark notification as read successfully")
                .build();
    }

    @PatchMapping("/notifications/read-all")
    public ApiResponse<Void> markAllAsRead() {

        notificationService.markAllAsRead();

        return ApiResponse.<Void>builder()
                .message("Mark all notifications as read successfully")
                .build();
    }

    @PostMapping("/admin/notifications")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<NotificationResponse> createNotification(
            @Valid @RequestBody CreateNotificationRequest request
    ) {

        return ApiResponse.<NotificationResponse>builder()
                .message("Create notification successfully")
                .data(notificationService.createNotification(request))
                .build();
    }
}