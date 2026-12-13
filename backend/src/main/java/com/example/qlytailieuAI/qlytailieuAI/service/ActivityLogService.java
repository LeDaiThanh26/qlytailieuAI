package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.dto.response.ActivityLogResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.*;
import com.example.qlytailieuAI.qlytailieuAI.repository.ActivityLogRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class ActivityLogService {

    private final ActivityLogRepository activityLogRepository;
    private final CurrentUserService currentUserService;

    // 5. GET /api/v1/activity-logs
    @Transactional(readOnly = true)
    public List<ActivityLogResponse> getMyActivityLogs() {

        User currentUser = currentUserService.getCurrentUser();

        return activityLogRepository
                .findByUserId(currentUser.getId())
                .stream()
                .map(this::mapToResponse)
                .toList();
    }

    // 6. GET /api/v1/admin/activity-logs
    @Transactional(readOnly = true)
    public List<ActivityLogResponse> getAllActivityLogs() {

        return activityLogRepository.findAllActivityLogs()
                .stream()
                .map(this::mapToResponse)
                .toList();
    }

    // Ghi nhật ký hoạt động từ các Service khác (sử dụng cùng transaction hiện tại để tránh deadlock/lock wait timeout)
    @Transactional
    public void log(
            User user,
            DocumentVersion documentVersion,
            DocumentShare documentShare,
            String action,
            String detail
    ) {

        ActivityLog activityLog = ActivityLog.builder()
                .user(user)
                .documentVersion(documentVersion)
                .documentShare(documentShare)
                .action(action)
                .detail(detail)
                .occurredAt(LocalDateTime.now())
                .build();

        activityLogRepository.save(activityLog);
    }

    // Ghi nhật ký cho người dùng hiện tại
    @Transactional
    public void logCurrentUser(
            DocumentVersion documentVersion,
            DocumentShare documentShare,
            String action,
            String detail
    ) {

        User currentUser = null;
        try {
            currentUser = currentUserService.getCurrentUser();
        } catch (Exception ignored) {
        }

        log(
                currentUser,
                documentVersion,
                documentShare,
                action,
                detail
        );
    }

    // Mapping Entity sang Response
    private ActivityLogResponse mapToResponse(ActivityLog log) {

        DocumentVersion version = log.getDocumentVersion();

        Document document = version != null
                ? version.getDocument()
                : null;

        User user = log.getUser();

        return ActivityLogResponse.builder()
                .logId(log.getId())

                .userId(user != null ? user.getId() : null)
                .userName(user != null ? user.getFullName() : null)
                .userEmail(user != null ? user.getEmail() : null)

                .documentId(document != null ? document.getId() : null)
                .documentTitle(document != null ? document.getTitle() : null)

                .versionId(version != null ? version.getId() : null)
                .versionNumber(
                        version != null ? version.getVersionNumber() : null
                )

                .shareId(
                        log.getDocumentShare() != null
                                ? log.getDocumentShare().getId()
                                : null
                )

                .action(log.getAction())
                .detail(log.getDetail())
                .occurredAt(log.getOccurredAt())
                .build();
    }
}