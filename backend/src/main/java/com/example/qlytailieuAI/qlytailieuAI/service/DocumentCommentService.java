package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.DocumentCommentRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentCommentResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.Document;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentComment;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentShare;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentCommentRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentShareRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Slf4j
@Service
@RequiredArgsConstructor
public class DocumentCommentService {

    private final DocumentCommentRepository commentRepository;
    private final DocumentAccessService accessService;
    private final DocumentShareRepository shareRepository;
    private final CurrentUserService currentUserService;
    private final NotificationService notificationService;

    @Transactional(readOnly = true)
    public List<DocumentCommentResponse> getComments(Integer documentId) {
        User user = currentUserService.getCurrentUser();
        Document doc = accessService.getAccessibleDocument(documentId, user);
        Integer ownerId = doc.getUploader() != null ? doc.getUploader().getId() : null;

        return commentRepository.findAllWithUserByDocumentId(documentId)
                .stream()
                .map(c -> toResponse(c, ownerId))
                .toList();
    }

    @Transactional
    public DocumentCommentResponse addComment(Integer documentId, DocumentCommentRequest request) {
        User user = currentUserService.getCurrentUser();
        Document doc = accessService.getAccessibleDocument(documentId, user);
        Integer ownerId = doc.getUploader() != null ? doc.getUploader().getId() : null;

        LocalDateTime now = LocalDateTime.now();
        Integer pageHint = (request.getPageHint() != null && request.getPageHint() > 0)
                ? request.getPageHint()
                : null;

        DocumentComment comment = DocumentComment.builder()
                .document(doc)
                .user(user)
                .content(request.getContent().trim())
                .pageHint(pageHint)
                .createdAt(now)
                .updatedAt(now)
                .build();
        comment = commentRepository.save(comment);

        notifyCollaborators(doc, user, comment.getContent());
        return toResponse(comment, ownerId);
    }

    @Transactional
    public void deleteComment(Integer documentId, Integer commentId) {
        User user = currentUserService.getCurrentUser();
        Document doc = accessService.getAccessibleDocument(documentId, user);

        DocumentComment comment = commentRepository.findById(commentId)
                .orElseThrow(() -> new AppException(ErrorCode.INVALID_REQUEST));
        if (!comment.getDocument().getId().equals(documentId)) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }

        boolean isAuthor = comment.getUser() != null && comment.getUser().getId().equals(user.getId());
        boolean isDocOwner = doc.getUploader() != null && doc.getUploader().getId().equals(user.getId());
        boolean isAdmin = currentUserService.isAdmin();

        if (!isAuthor && !isDocOwner && !isAdmin) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }
        commentRepository.delete(comment);
    }

    private void notifyCollaborators(Document doc, User author, String content) {
        try {
            LocalDateTime now = LocalDateTime.now();
            Set<Integer> notifiedIds = new HashSet<>();
            notifiedIds.add(author.getId());

            String snippet = content.length() > 100 ? content.substring(0, 100) + "..." : content;
            String title = "Bình luận mới trên tài liệu";
            String body = author.getFullName() + " đã bình luận trên \"" + doc.getTitle() + "\": \"" + snippet + "\"";

            if (doc.getUploader() != null && notifiedIds.add(doc.getUploader().getId())) {
                notificationService.sendNotificationToUser(doc.getUploader(), author, title, body);
            }

            List<DocumentShare> shares = shareRepository.findAllByDocument_IdOrderByCreatedAtDesc(doc.getId());
            for (DocumentShare s : shares) {
                User target = s.getSharedToUser();
                if (target == null) continue;
                if (s.getExpiresAt() != null && s.getExpiresAt().isBefore(now)) continue;
                if (notifiedIds.add(target.getId())) {
                    notificationService.sendNotificationToUser(target, author, title, body);
                }
            }
        } catch (Exception e) {
            log.warn("Không thể gửi thông báo bình luận cho docId={}: {}", doc.getId(), e.getMessage());
        }
    }

    private DocumentCommentResponse toResponse(DocumentComment c, Integer docOwnerId) {
        User author = c.getUser();
        Integer uid = author != null ? author.getId() : null;
        return DocumentCommentResponse.builder()
                .id(c.getId())
                .documentId(c.getDocument().getId())
                .userId(uid)
                .userName(author != null ? author.getFullName() : "Người dùng")
                .userEmail(author != null ? author.getEmail() : null)
                .owner(uid != null && uid.equals(docOwnerId))
                .content(c.getContent())
                .pageHint(c.getPageHint())
                .createdAt(c.getCreatedAt())
                .build();
    }
}
