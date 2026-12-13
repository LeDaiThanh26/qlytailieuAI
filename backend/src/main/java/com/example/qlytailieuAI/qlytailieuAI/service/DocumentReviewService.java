package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.RejectReviewRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.ReviewResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.Document;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentReview;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentVersion;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentReviewRepository;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class DocumentReviewService {

    private final DocumentReviewRepository reviewRepository;
    private final DocumentRepository documentRepository;
    private final CurrentUserService currentUserService;
    private final ActivityLogService activityLogService;
    private final NotificationService notificationService;

    // 1. Danh sách kiểm duyệt có hỗ trợ lọc theo trạng thái (PENDING, APPROVED, REJECTED, hoặc null/rỗng cho tất cả)
    @Transactional(readOnly = true)
    public List<ReviewResponse> getReviews(String status) {
        List<DocumentReview> reviews;
        if (status == null || status.isBlank() || "ALL".equalsIgnoreCase(status)) {
            reviews = reviewRepository.findAllReviews();
        } else {
            reviews = reviewRepository.findReviewsByStatus(status.trim().toUpperCase());
        }

        return reviews.stream()
                .map(this::mapToResponse)
                .toList();
    }

    // Tương thích ngược: danh sách tài liệu chờ kiểm duyệt
    @Transactional(readOnly = true)
    public List<ReviewResponse> getPendingReviews() {
        return getReviews("PENDING");
    }

    // 2. Chi tiết kiểm duyệt
    @Transactional(readOnly = true)
    public ReviewResponse getReviewDetail(Integer reviewId) {

        DocumentReview review = getReviewOrThrow(reviewId);

        return mapToResponse(review);
    }

    // 3. Phê duyệt tài liệu
    @Transactional
    public ReviewResponse approveReview(Integer reviewId) {

        DocumentReview review = getReviewOrThrow(reviewId);

        validatePendingReview(review);

        User reviewer = currentUserService.getCurrentUser();

        review.setReviewResult("APPROVED");
        review.setReason(null);
        review.setReviewer(reviewer);
        review.setReviewedAt(LocalDateTime.now());

        DocumentReview savedReview = reviewRepository.save(review);

        Document document = null;
        if (review.getDocumentVersion() != null && review.getDocumentVersion().getDocument() != null) {
            document = review.getDocumentVersion().getDocument();
            document.setStatus("ACTIVE");
            documentRepository.save(document);
        }

        // Ghi nhật ký hoạt động
        try {
            activityLogService.logCurrentUser(
                    review.getDocumentVersion(),
                    null,
                    "APPROVE_REVIEW",
                    "Phê duyệt tài liệu: " + (document != null ? document.getTitle() : ("#" + reviewId))
            );
        } catch (Exception ignored) {}

        // Gửi thông báo tới người tải lên
        try {
            if (document != null && document.getUploader() != null) {
                notificationService.sendNotificationToUser(
                        document.getUploader(),
                        reviewer,
                        "Tài liệu đã được phê duyệt",
                        "Tài liệu \"" + document.getTitle() + "\" đã được quản trị viên phê duyệt thành công."
                );
            }
        } catch (Exception ignored) {}

        return mapToResponse(savedReview);
    }

    // 4. Từ chối tài liệu
    @Transactional
    public ReviewResponse rejectReview(
            Integer reviewId,
            RejectReviewRequest request
    ) {

        DocumentReview review = getReviewOrThrow(reviewId);

        validatePendingReview(review);

        User reviewer = currentUserService.getCurrentUser();

        review.setReviewResult("REJECTED");
        review.setReason(request.getReason());
        review.setReviewer(reviewer);
        review.setReviewedAt(LocalDateTime.now());

        DocumentReview savedReview = reviewRepository.save(review);

        Document document = null;
        if (review.getDocumentVersion() != null && review.getDocumentVersion().getDocument() != null) {
            document = review.getDocumentVersion().getDocument();
            document.setStatus("REJECTED");
            documentRepository.save(document);
        }

        // Ghi nhật ký hoạt động
        try {
            activityLogService.logCurrentUser(
                    review.getDocumentVersion(),
                    null,
                    "REJECT_REVIEW",
                    "Từ chối tài liệu: " + (document != null ? document.getTitle() : ("#" + reviewId)) + " (Lý do: " + request.getReason() + ")"
            );
        } catch (Exception ignored) {}

        // Gửi thông báo tới người tải lên
        try {
            if (document != null && document.getUploader() != null) {
                notificationService.sendNotificationToUser(
                        document.getUploader(),
                        reviewer,
                        "Tài liệu bị từ chối",
                        "Tài liệu \"" + document.getTitle() + "\" đã bị từ chối kiểm duyệt. Lý do: " + request.getReason()
                );
            }
        } catch (Exception ignored) {}

        return mapToResponse(savedReview);
    }

    // 5. Lịch sử kiểm duyệt của tài liệu (chỉ chủ sở hữu hoặc Admin)
    @Transactional(readOnly = true)
    public List<ReviewResponse> getReviewHistory(Integer documentId) {
        User currentUser = currentUserService.getCurrentUser();
        Document document = documentRepository.findByIdAndDeletedFalse(documentId)
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_NOT_EXISTED));

        boolean isOwner = document.getUploader() != null
                && document.getUploader().getId().equals(currentUser.getId());
        if (!isOwner && !currentUserService.isAdmin()) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        return reviewRepository.findReviewHistory(documentId)
                .stream()
                .map(this::mapToResponse)
                .toList();
    }

    private DocumentReview getReviewOrThrow(Integer reviewId) {

        return reviewRepository.findReviewDetail(reviewId)
                .orElseThrow(() ->
                        new AppException(ErrorCode.REVIEW_NOT_EXISTED)
                );
    }

    private void validatePendingReview(DocumentReview review) {

        if (!"PENDING".equals(review.getReviewResult())) {
            throw new AppException(ErrorCode.REVIEW_ALREADY_PROCESSED);
        }
    }

    private ReviewResponse mapToResponse(DocumentReview review) {

        DocumentVersion version = review.getDocumentVersion();
        Document document = version != null ? version.getDocument() : null;

        String submittedBy = null;
        LocalDateTime createdAt = null;
        if (document != null && document.getUploader() != null) {
            submittedBy = document.getUploader().getFullName();
        }
        if (version != null && version.getCreatedAt() != null) {
            createdAt = version.getCreatedAt();
        } else if (document != null) {
            createdAt = document.getUploadedAt();
        }

        String reviewerName = review.getReviewer() != null ? review.getReviewer().getFullName() : null;

        return ReviewResponse.builder()
                .reviewId(review.getId())

                .documentId(document != null ? document.getId() : null)
                .documentTitle(document != null ? document.getTitle() : null)

                .versionId(version != null ? version.getId() : null)
                .versionNumber(version != null ? version.getVersionNumber() : null)

                .originalFilename(version != null ? version.getOriginalFilename() : null)
                .fileSize(version != null ? version.getFileSize() : null)

                .autoReviewResult(review.getAutoReviewResult())

                .reviewResult(review.getReviewResult())
                .reason(review.getReason())

                .reviewerId(
                        review.getReviewer() != null
                                ? review.getReviewer().getId()
                                : null
                )
                .reviewerName(reviewerName)
                .submittedBy(submittedBy)
                .createdAt(createdAt)

                .reviewedAt(review.getReviewedAt())
                .build();
    }
}