package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.CreateShareRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.*;
import com.example.qlytailieuAI.qlytailieuAI.entity.*;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DocumentShareService {

    private final DocumentRepository documentRepository;
    private final DocumentShareRepository documentShareRepository;
    private final DocumentVersionRepository documentVersionRepository;
    private final DocumentStarRepository documentStarRepository;
    private final UserRepository userRepository;
    private final ActivityLogRepository activityLogRepository;
    private final ActivityLogService activityLogService;
    private final ExtractedContentRepository extractedContentRepository;
    private final NotificationService notificationService;

    // 1. Tạo lượt chia sẻ.
    @Transactional
    public DocumentShareResponse createShare(
            Integer documentId,
            CreateShareRequest request,
            User currentUser
    ) {

        // Chỉ chủ sở hữu mới được chia sẻ tài liệu.
        Document document = getOwnedDocument(documentId, currentUser);

        if ("PENDING_REVIEW".equalsIgnoreCase(document.getStatus())
                || "REJECTED".equalsIgnoreCase(document.getStatus())) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        // Kiểm tra accessLevel.
        String accessLevel = request.getAccessLevel()
                .trim()
                .toUpperCase();

        if (!accessLevel.equals("VIEW")
                && !accessLevel.equals("DOWNLOAD")) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }

        // Kiểm tra thời hạn.
        if (request.getExpiresAt() != null
                && !request.getExpiresAt().isAfter(LocalDateTime.now())) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }

        // Nếu có người nhận cụ thể thì kiểm tra người dùng tồn tại.
        User sharedToUser = null;

        if (request.getSharedToUserId() != null) {
            sharedToUser = userRepository
                    .findById(request.getSharedToUserId())
                    .orElseThrow(() ->
                            new AppException(ErrorCode.USER_NOT_EXISTED)
                    );
        } else if (StringUtils.hasText(request.getEmail())) {
            sharedToUser = userRepository
                    .findByEmailIgnoreCase(request.getEmail().trim())
                    .orElseThrow(() ->
                            new AppException(ErrorCode.USER_NOT_EXISTED)
                    );
        }

        if (sharedToUser != null) {
            // Không cho phép chia sẻ cho chính mình.
            if (sharedToUser.getId().equals(currentUser.getId())) {
                throw new AppException(ErrorCode.INVALID_REQUEST);
            }
        }

        // Kiểm tra xem đã có lượt chia sẻ trước đó chưa (để tránh tạo bản ghi trùng lặp)
        DocumentShare share;
        if (sharedToUser != null) {
            Optional<DocumentShare> existingOpt = documentShareRepository
                    .findFirstByDocument_IdAndSharedToUser_IdOrderByCreatedAtDesc(
                            document.getId(),
                            sharedToUser.getId()
                    );
            if (existingOpt.isPresent()) {
                share = existingOpt.get();
                share.setAccessLevel(accessLevel);
                share.setExpiresAt(request.getExpiresAt());
                share.setCreatedAt(LocalDateTime.now());
            } else {
                share = DocumentShare.builder()
                        .document(document)
                        .sharedByUser(currentUser)
                        .sharedToUser(sharedToUser)
                        .accessLevel(accessLevel)
                        .shareToken(UUID.randomUUID().toString())
                        .createdAt(LocalDateTime.now())
                        .expiresAt(request.getExpiresAt())
                        .build();
            }
        } else {
            // Liên kết công khai: nếu đã có thì cập nhật, tránh tạo nhiều liên kết công khai thừa thãi
            Optional<DocumentShare> existingOpt = documentShareRepository
                    .findFirstByDocument_IdAndSharedToUserIsNullOrderByCreatedAtDesc(
                            document.getId()
                    );
            if (existingOpt.isPresent()) {
                share = existingOpt.get();
                share.setAccessLevel(accessLevel);
                share.setExpiresAt(request.getExpiresAt());
            } else {
                share = DocumentShare.builder()
                        .document(document)
                        .sharedByUser(currentUser)
                        .sharedToUser(null)
                        .accessLevel(accessLevel)
                        .shareToken(UUID.randomUUID().toString())
                        .createdAt(LocalDateTime.now())
                        .expiresAt(request.getExpiresAt())
                        .build();
            }
        }

        share = documentShareRepository.save(share);

        try {
            DocumentVersion currentV = documentVersionRepository
                    .findByDocument_IdAndIsCurrentTrue(document.getId())
                    .orElse(null);
            String targetDesc = sharedToUser != null ? sharedToUser.getEmail() : "Liên kết công khai";
            activityLogService.log(
                    currentUser,
                    currentV,
                    null, // Truyền null để không tạo khóa ngoại và tránh deadlock lock-wait timeout với REQUIRES_NEW
                    "SHARE",
                    "Chia sẻ tài liệu '" + document.getTitle() + "' cho: " + targetDesc + " (Quyền: " + accessLevel + ")"
            );
        } catch (Exception ignored) {
        }

        // Tự động tạo thông báo gửi tới người nhận khi được chia sẻ tài liệu
        if (sharedToUser != null) {
            try {
                String senderName = currentUser.getFullName() != null && !currentUser.getFullName().isBlank()
                        ? currentUser.getFullName()
                        : currentUser.getEmail();
                String notifTitle = "Tài liệu được chia sẻ";
                String notifContent = senderName + " đã chia sẻ tài liệu \"" + document.getTitle() + "\" với bạn.";
                notificationService.sendNotificationToUser(sharedToUser, currentUser, notifTitle, notifContent);
            } catch (Exception ignored) {
            }
        }

        return toShareResponse(share);
    }

    // 2. Xem danh sách lượt chia sẻ của tài liệu.
    @Transactional(readOnly = true)
    public List<DocumentShareResponse> getShares(
            Integer documentId,
            User currentUser
    ) {

        getOwnedDocument(documentId, currentUser);

        List<DocumentShare> list = documentShareRepository
                .findAllByDocument_IdOrderByCreatedAtDesc(documentId);

        // Khử trùng lặp: mỗi người nhận (hoặc liên kết công khai) chỉ hiển thị 1 dòng mới nhất
        Map<String, DocumentShare> uniqueShares = new LinkedHashMap<>();
        for (DocumentShare s : list) {
            String key = s.getSharedToUser() != null ? "user_" + s.getSharedToUser().getId() : "public";
            uniqueShares.putIfAbsent(key, s);
        }

        return uniqueShares.values()
                .stream()
                .map(this::toShareResponse)
                .toList();
    }

    // 3. Thu hồi quyền chia sẻ.
    @Transactional
    public void revokeShare(
            Integer shareId,
            User currentUser
    ) {

        DocumentShare share = documentShareRepository
                .findByIdAndSharedByUser_Id(
                        shareId,
                        currentUser.getId()
                )
                .orElseThrow(() ->
                        new AppException(ErrorCode.FORBIDDEN)
                );

        String docTitle = share.getDocument() != null ? share.getDocument().getTitle() : "";

        // Gỡ khóa ngoại trong ActivityLog trước để không bị lỗi Foreign Key khi xóa
        try {
            activityLogRepository.detachDocumentShare(shareId);
        } catch (Exception ignored) {
        }

        // Chỉ người tạo lượt chia sẻ mới được thu hồi.
        documentShareRepository.delete(share);

        try {
            activityLogService.log(
                    currentUser,
                    null,
                    null, // Không gắn khóa ngoại tới lượt chia sẻ đã xóa
                    "REVOKE_SHARE",
                    "Thu hồi quyền chia sẻ tài liệu: " + docTitle
            );
        } catch (Exception ignored) {
        }
    }

    // 4. Danh sách tài liệu được chia sẻ trực tiếp cho tôi.
    @Transactional(readOnly = true)
    public List<SharedDocumentResponse> getSharedDocuments(
            User currentUser
    ) {

        List<DocumentShare> shares = documentShareRepository
                .findActiveSharesForUser(
                        currentUser.getId(),
                        LocalDateTime.now()
                );

        // Khử trùng lặp theo documentId để người nhận không bị thấy 2 tài liệu giống nhau
        Map<Integer, DocumentShare> uniqueByDoc = new LinkedHashMap<>();
        for (DocumentShare s : shares) {
            if (s.getDocument() != null) {
                uniqueByDoc.putIfAbsent(s.getDocument().getId(), s);
            }
        }

        Set<Integer> starredIds = uniqueByDoc.isEmpty()
                ? Set.of()
                : documentStarRepository.findStarredDocumentIdsByUserId(currentUser.getId());

        return uniqueByDoc.values()
                .stream()
                .map(s -> toSharedDocumentResponse(s, starredIds.contains(s.getDocument().getId())))
                .toList();
    }

    // 5. Truy cập tài liệu bằng shareToken.
    @Transactional(readOnly = true)
    public SharedDocumentDetailResponse getSharedDocumentByToken(
            String shareToken
    ) {
        DocumentShare share = getValidShareByToken(shareToken);
        Document document = share.getDocument();

        // Luôn lấy phiên bản hiện hành.
        DocumentVersion version = documentVersionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(
                        document.getId()
                )
                .orElse(null);

        // Lấy nội dung đã được AI trích xuất (nếu có) để người xem có thể đọc văn bản trực tiếp
        String extractedText = null;
        if (version != null) {
            extractedText = extractedContentRepository
                    .findTopByDocumentVersion_IdOrderByCreatedAtDesc(version.getId())
                    .map(ExtractedContent::getContent)
                    .orElse(null);
        }

        return SharedDocumentDetailResponse.builder()
                .documentId(document.getId())
                .title(document.getTitle())
                .documentType(document.getDocumentType())
                .status(document.getStatus())
                .versionId(version == null ? null : version.getId())
                .versionNumber(
                        version == null ? null : version.getVersionNumber()
                )
                .originalFilename(
                        version == null ? null : version.getOriginalFilename()
                )
                .fileSize(version == null ? null : version.getFileSize())
                .accessLevel(share.getAccessLevel())
                .uploadedAt(document.getUploadedAt())
                .sharedAt(share.getCreatedAt())
                .expiresAt(share.getExpiresAt())
                .extractedContent(extractedText)
                .build();
    }

    // 6. Lấy phiên bản để tải xuống qua shareToken
    @Transactional(readOnly = true)
    public DocumentVersion getSharedDocumentVersionForDownload(String shareToken) {
        DocumentShare share = getValidShareByToken(shareToken);

        if (!"DOWNLOAD".equalsIgnoreCase(share.getAccessLevel())) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        return documentVersionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(
                        share.getDocument().getId()
                )
                .orElseThrow(() ->
                        new AppException(ErrorCode.DOCUMENT_NOT_EXISTED)
                );
    }

    // 7. Lấy phiên bản để xem trước qua shareToken
    @Transactional(readOnly = true)
    public DocumentVersion getSharedDocumentVersionForPreview(String shareToken) {
        DocumentShare share = getValidShareByToken(shareToken);

        return documentVersionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(
                        share.getDocument().getId()
                )
                .orElseThrow(() ->
                        new AppException(ErrorCode.DOCUMENT_NOT_EXISTED)
                );
    }

    private DocumentShare getValidShareByToken(String shareToken) {
        if (!StringUtils.hasText(shareToken)) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }

        DocumentShare share = documentShareRepository
                .findByShareToken(shareToken)
                .orElseThrow(() ->
                        new AppException(ErrorCode.FORBIDDEN)
                );

        // Chỉ cho phép truy cập ẩn danh đối với liên kết chia sẻ công khai (sharedToUser == null)
        if (share.getSharedToUser() != null) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        LocalDateTime now = LocalDateTime.now();

        // Kiểm tra token hết hạn.
        if (share.getExpiresAt() != null
                && !share.getExpiresAt().isAfter(now)) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        Document document = share.getDocument();

        // Không cho truy cập tài liệu đã bị xóa hoặc đang chờ duyệt / bị từ chối.
        if (Boolean.TRUE.equals(document.getDeleted())) {
            throw new AppException(ErrorCode.DOCUMENT_NOT_EXISTED);
        }
        if ("PENDING_REVIEW".equalsIgnoreCase(document.getStatus())
                || "REJECTED".equalsIgnoreCase(document.getStatus())) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        return share;
    }

    // Kiểm tra tài liệu thuộc người dùng hiện tại.
    private Document getOwnedDocument(
            Integer documentId,
            User currentUser
    ) {

        Document document = documentRepository
                .findByIdAndDeletedFalse(documentId)
                .orElseThrow(() ->
                        new AppException(ErrorCode.DOCUMENT_NOT_EXISTED)
                );

        if (document.getUploader() == null
                || !document.getUploader().getId().equals(currentUser.getId())) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        return document;
    }

    private DocumentShareResponse toShareResponse(
            DocumentShare share
    ) {
        User sharedBy = share.getSharedByUser();
        User sharedTo = share.getSharedToUser();

        return DocumentShareResponse.builder()
                .id(share.getId())
                .documentId(share.getDocument().getId())
                .documentTitle(share.getDocument().getTitle())
                .sharedByUserId(sharedBy != null ? sharedBy.getId() : null)
                .sharedByUserName(sharedBy != null ? sharedBy.getFullName() : null)
                .sharedByUserEmail(sharedBy != null ? sharedBy.getEmail() : null)
                .sharedToUserId(sharedTo != null ? sharedTo.getId() : null)
                .sharedToUserName(sharedTo != null ? sharedTo.getFullName() : null)
                .sharedToUserEmail(sharedTo != null ? sharedTo.getEmail() : null)
                .accessLevel(share.getAccessLevel())
                .shareToken(share.getShareToken())
                .createdAt(share.getCreatedAt())
                .expiresAt(share.getExpiresAt())
                .build();
    }

    private SharedDocumentResponse toSharedDocumentResponse(
            DocumentShare share,
            boolean starred
    ) {
        Document document = share.getDocument();
        DocumentVersion version = documentVersionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(
                        document.getId()
                )
                .orElse(null);

        User sharedByUser = share.getSharedByUser();
        User uploader = document.getUploader();

        return SharedDocumentResponse.builder()
                .shareId(share.getId())
                .documentId(document.getId())
                .documentTitle(document.getTitle())
                .documentType(document.getDocumentType())
                .status(document.getStatus())
                .versionId(version == null ? null : version.getId())
                .versionNumber(version == null ? null : version.getVersionNumber())
                .originalFilename(version == null ? null : version.getOriginalFilename())
                .fileSize(version == null ? null : version.getFileSize())
                .accessLevel(share.getAccessLevel())
                .sharedByUserId(sharedByUser != null ? sharedByUser.getId() : null)
                .sharedByUserName(sharedByUser != null ? sharedByUser.getFullName() : null)
                .sharedByUserEmail(sharedByUser != null ? sharedByUser.getEmail() : null)
                .ownerId(uploader != null ? uploader.getId() : null)
                .ownerName(uploader != null ? uploader.getFullName() : null)
                .uploadedAt(document.getUploadedAt())
                .updatedAt(document.getUpdatedAt())
                .sharedAt(share.getCreatedAt())
                .expiresAt(share.getExpiresAt())
                .starred(starred)
                .build();
    }
}