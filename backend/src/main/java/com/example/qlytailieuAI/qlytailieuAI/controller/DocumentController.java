package com.example.qlytailieuAI.qlytailieuAI.controller;

import com.example.qlytailieuAI.qlytailieuAI.client.AiServiceClient;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.ApiResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.DocumentCommentRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.DocumentCreationRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.DocumentUpdateRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentCommentResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentStarResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentVersionResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DuplicateCheckResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentVersion;
import com.example.qlytailieuAI.qlytailieuAI.service.ActivityLogService;
import com.example.qlytailieuAI.qlytailieuAI.service.DocumentCommentService;
import com.example.qlytailieuAI.qlytailieuAI.service.DocumentService;
import jakarta.validation.Valid;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;

@RestController
@RequestMapping("/documents")
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
@Slf4j
public class DocumentController {

    private static final Set<String> PDF_CONVERTIBLE_EXTS = Set.of(
            ".pptx", ".ppt", ".ppsx", ".potx", ".odp", ".docx", ".doc", ".odt"
    );

    DocumentService documentService;
    DocumentCommentService documentCommentService;
    ActivityLogService activityLogService;
    AiServiceClient aiServiceClient;

    @PostMapping(value = "/check-duplicate", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<DuplicateCheckResponse> checkDuplicate(
            @RequestParam("file") MultipartFile file
    ) {
        return ApiResponse.<DuplicateCheckResponse>builder()
                .data(documentService.checkDuplicateBeforeUpload(file))
                .build();
    }

    @GetMapping("/starred")
    public ApiResponse<List<DocumentResponse>> getStarredDocuments() {
        return ApiResponse.<List<DocumentResponse>>builder()
                .data(documentService.getStarredDocuments())
                .build();
    }

    @PostMapping("/{documentId}/star")
    public ApiResponse<DocumentStarResponse> toggleStar(
            @PathVariable Integer documentId
    ) {
        return ApiResponse.<DocumentStarResponse>builder()
                .data(documentService.toggleStar(documentId))
                .build();
    }

    @GetMapping("/{documentId}/comments")
    public ApiResponse<List<DocumentCommentResponse>> getComments(
            @PathVariable Integer documentId
    ) {
        return ApiResponse.<List<DocumentCommentResponse>>builder()
                .data(documentCommentService.getComments(documentId))
                .build();
    }

    @PostMapping("/{documentId}/comments")
    public ApiResponse<DocumentCommentResponse> addComment(
            @PathVariable Integer documentId,
            @Valid @RequestBody DocumentCommentRequest request
    ) {
        return ApiResponse.<DocumentCommentResponse>builder()
                .data(documentCommentService.addComment(documentId, request))
                .build();
    }

    @DeleteMapping("/{documentId}/comments/{commentId}")
    public ApiResponse<Void> deleteComment(
            @PathVariable Integer documentId,
            @PathVariable Integer commentId
    ) {
        documentCommentService.deleteComment(documentId, commentId);
        return ApiResponse.<Void>builder()
                .message("Đã xóa bình luận")
                .build();
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<DocumentResponse> createDocument(
            @ModelAttribute @Valid DocumentCreationRequest request
    ) {

        return ApiResponse.<DocumentResponse>builder()
                .data(documentService.createDocument(request))
                .build();
    }

    @GetMapping
    public ApiResponse<List<DocumentResponse>> getDocuments(
            @RequestParam(required = false) Integer folderId
    ) {

        return ApiResponse.<List<DocumentResponse>>builder()
                .data(documentService.getDocuments(folderId))
                .build();
    }

    @GetMapping("/trash")
    public ApiResponse<List<DocumentResponse>> getTrashDocuments() {
        return ApiResponse.<List<DocumentResponse>>builder()
                .data(documentService.getTrashDocuments())
                .build();
    }

    @PostMapping("/{documentId}/restore")
    public ApiResponse<DocumentResponse> restoreDocument(
            @PathVariable Integer documentId
    ) {
        return ApiResponse.<DocumentResponse>builder()
                .message("Document restored successfully")
                .data(documentService.restoreDocument(documentId))
                .build();
    }

    @DeleteMapping("/{documentId}/permanent")
    public ApiResponse<Void> permanentlyDeleteDocument(
            @PathVariable Integer documentId
    ) {
        documentService.permanentlyDeleteDocument(documentId);
        return ApiResponse.<Void>builder()
                .message("Document permanently deleted")
                .build();
    }

    @DeleteMapping("/trash")
    public ApiResponse<Integer> emptyTrash() {
        int count = documentService.emptyTrash();
        return ApiResponse.<Integer>builder()
                .message("Trash emptied successfully")
                .data(count)
                .build();
    }

    @GetMapping("/{documentId}")
    public ApiResponse<DocumentResponse> getDocument(
            @PathVariable Integer documentId
    ) {

        return ApiResponse.<DocumentResponse>builder()
                .data(documentService.getDocument(documentId))
                .build();
    }

    @PatchMapping("/{documentId}")
    public ApiResponse<DocumentResponse> updateDocument(
            @PathVariable Integer documentId,
            @RequestBody @Valid DocumentUpdateRequest request
    ) {

        return ApiResponse.<DocumentResponse>builder()
                .data(documentService.updateDocument(documentId, request))
                .build();
    }

    @DeleteMapping("/{documentId}")
    public ApiResponse<Void> deleteDocument(
            @PathVariable Integer documentId
    ) {

        documentService.deleteDocument(documentId);

        return ApiResponse.<Void>builder()
                .message("Document deleted successfully")
                .build();
    }

    @GetMapping("/{documentId}/download")
    public ResponseEntity<Resource> downloadDocument(
            @PathVariable Integer documentId
    ) {

        DocumentVersion version =
                documentService.getCurrentDocumentVersionForDownload(documentId);

        try {
            activityLogService.logCurrentUser(
                    version,
                    null,
                    "DOWNLOAD",
                    "Tải xuống tài liệu: " + version.getOriginalFilename()
            );
        } catch (Exception ignored) {
        }

        return createFileResponse(version, false);
    }

    @GetMapping("/{documentId}/preview")
    public ResponseEntity<Resource> previewDocument(
            @PathVariable Integer documentId
    ) {

        DocumentVersion version =
                documentService.getCurrentDocumentVersion(documentId);

        String filename = version.getOriginalFilename() == null ? "" : version.getOriginalFilename().toLowerCase();
        int dotIdx = filename.lastIndexOf('.');
        String ext = dotIdx >= 0 ? filename.substring(dotIdx) : "";
        if (PDF_CONVERTIBLE_EXTS.contains(ext)) {
            try {
                byte[] pdfBytes = aiServiceClient.convertToPdf(version.getStoragePath());
                if (pdfBytes != null && pdfBytes.length > 0) {
                    String pdfName = (dotIdx >= 0 ? version.getOriginalFilename().substring(0, dotIdx) : version.getOriginalFilename()) + ".pdf";
                    ContentDisposition disposition = ContentDisposition
                            .builder("inline")
                            .filename(pdfName, StandardCharsets.UTF_8)
                            .build();
                    return ResponseEntity.ok()
                            .contentType(MediaType.APPLICATION_PDF)
                            .contentLength(pdfBytes.length)
                            .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                            .body(new ByteArrayResource(pdfBytes));
                }
            } catch (Exception e) {
                log.warn("Không thể chuyển {} sang PDF để xem trước, trả về file gốc: {}", version.getOriginalFilename(), e.getMessage());
            }
        }

        return createFileResponse(version, true);
    }

    @PostMapping(
            value = "/{documentId}/versions",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE
    )
    public ApiResponse<DocumentVersionResponse> uploadNewVersion(
            @PathVariable Integer documentId,
            @RequestParam("file") MultipartFile file,
            @RequestParam(required = false) String notes
    ) {

        return ApiResponse.<DocumentVersionResponse>builder()
                .data(documentService.uploadNewVersion(
                        documentId,
                        file,
                        notes
                ))
                .build();
    }

    @GetMapping("/{documentId}/versions")
    public ApiResponse<List<DocumentVersionResponse>> getDocumentVersions(
            @PathVariable Integer documentId
    ) {

        return ApiResponse.<List<DocumentVersionResponse>>builder()
                .data(documentService.getDocumentVersions(documentId))
                .build();
    }

    @GetMapping("/{documentId}/versions/{versionId}")
    public ApiResponse<DocumentVersionResponse> getDocumentVersion(
            @PathVariable Integer documentId,
            @PathVariable Integer versionId
    ) {

        return ApiResponse.<DocumentVersionResponse>builder()
                .data(documentService.getDocumentVersion(
                        documentId,
                        versionId
                ))
                .build();
    }

    // GET /api/v1/documents/{documentId}/versions/{versionId}/download
    @GetMapping("/{documentId}/versions/{versionId}/download")
    public ResponseEntity<Resource> downloadDocumentVersion(
            @PathVariable Integer documentId,
            @PathVariable Integer versionId
    ) {

        DocumentVersion version =
                documentService.getDocumentVersionForDownload(
                        documentId,
                        versionId
                );

        try {
            activityLogService.logCurrentUser(
                    version,
                    null,
                    "DOWNLOAD_VERSION",
                    "Tải xuống phiên bản v" + version.getVersionNumber() + ": " + version.getOriginalFilename()
            );
        } catch (Exception ignored) {
        }

        return createFileResponse(version, false);
    }

    // POST /api/v1/documents/{documentId}/versions/{versionId}/restore
    @PostMapping("/{documentId}/versions/{versionId}/restore")
    public ApiResponse<DocumentVersionResponse> restoreVersion(
            @PathVariable Integer documentId,
            @PathVariable Integer versionId
    ) {

        return ApiResponse.<DocumentVersionResponse>builder()
                .data(documentService.restoreVersion(
                        documentId,
                        versionId
                ))
                .build();
    }

    // ================= PRIVATE METHODS =================

    private ResponseEntity<Resource> createFileResponse(
            DocumentVersion version,
            boolean inline
    ) {

        Resource resource = documentService.loadFile(
                version.getStoragePath()
        );

        MediaType mediaType = MediaTypeFactory
                .getMediaType(version.getOriginalFilename())
                .orElse(MediaType.APPLICATION_OCTET_STREAM);

        boolean unsafeInline = inline && (
                MediaType.TEXT_HTML.isCompatibleWith(mediaType)
                || MediaType.APPLICATION_XHTML_XML.isCompatibleWith(mediaType)
                || "image/svg+xml".equalsIgnoreCase(mediaType.toString())
        );

        ContentDisposition disposition = ContentDisposition
                .builder(inline && !unsafeInline ? "inline" : "attachment")
                .filename(
                        version.getOriginalFilename(),
                        StandardCharsets.UTF_8
                )
                .build();

        return ResponseEntity.ok()
                .contentType(unsafeInline ? MediaType.APPLICATION_OCTET_STREAM : mediaType)
                .contentLength(version.getFileSize())
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        disposition.toString()
                )
                .body(resource);
    }
}