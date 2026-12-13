package com.example.qlytailieuAI.qlytailieuAI.controller;

import com.example.qlytailieuAI.qlytailieuAI.client.AiServiceClient;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.ApiResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.CreateShareRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentShareResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.SharedDocumentDetailResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.SharedDocumentResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentVersion;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.service.CurrentUserService;
import com.example.qlytailieuAI.qlytailieuAI.service.DocumentService;
import com.example.qlytailieuAI.qlytailieuAI.service.DocumentShareService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;

@RestController
@RequestMapping
@RequiredArgsConstructor
@Slf4j
public class DocumentShareController {

    private static final Set<String> PDF_CONVERTIBLE_EXTS = Set.of(
            ".pptx", ".ppt", ".ppsx", ".potx", ".odp", ".docx", ".doc", ".odt"
    );

    private final DocumentShareService documentShareService;
    private final DocumentService documentService;
    private final CurrentUserService currentUserService;
    private final AiServiceClient aiServiceClient;

    @PostMapping("/documents/{documentId}/shares")
    public ApiResponse<DocumentShareResponse> createShare(
            @PathVariable Integer documentId,
            @Valid @RequestBody CreateShareRequest request
    ) {

        User user = currentUserService.getCurrentUser();

        DocumentShareResponse result =
                documentShareService.createShare(
                        documentId,
                        request,
                        user
                );

        return ApiResponse.<DocumentShareResponse>builder()
                .code(1000)
                .message("Chia sẻ tài liệu thành công")
                .data(result)
                .build();
    }

    @GetMapping("/documents/{documentId}/shares")
    public ApiResponse<List<DocumentShareResponse>> getShares(
            @PathVariable Integer documentId
    ) {

        User user = currentUserService.getCurrentUser();

        List<DocumentShareResponse> result =
                documentShareService.getShares(documentId, user);

        return ApiResponse.<List<DocumentShareResponse>>builder()
                .code(1000)
                .message("Lấy danh sách chia sẻ thành công")
                .data(result)
                .build();
    }

    @DeleteMapping("/shares/{shareId}")
    public ApiResponse<Void> revokeShare(
            @PathVariable Integer shareId
    ) {

        User user = currentUserService.getCurrentUser();

        documentShareService.revokeShare(shareId, user);

        return ApiResponse.<Void>builder()
                .code(1000)
                .message("Thu hồi quyền chia sẻ thành công")
                .build();
    }

    @GetMapping("/shared/documents")
    public ApiResponse<List<SharedDocumentResponse>> getSharedDocuments() {

        User user = currentUserService.getCurrentUser();

        List<SharedDocumentResponse> result =
                documentShareService.getSharedDocuments(user);

        return ApiResponse.<List<SharedDocumentResponse>>builder()
                .code(1000)
                .message("Lấy danh sách tài liệu được chia sẻ thành công")
                .data(result)
                .build();
    }

    @GetMapping("/shared/{shareToken}")
    public ApiResponse<SharedDocumentDetailResponse> getSharedDocument(
            @PathVariable String shareToken
    ) {

        SharedDocumentDetailResponse result =
                documentShareService.getSharedDocumentByToken(shareToken);

        return ApiResponse.<SharedDocumentDetailResponse>builder()
                .code(1000)
                .message("Truy cập tài liệu chia sẻ thành công")
                .data(result)
                .build();
    }

    @GetMapping("/shared/{shareToken}/download")
    public ResponseEntity<Resource> downloadSharedDocument(
            @PathVariable String shareToken
    ) {
        DocumentVersion version =
                documentShareService.getSharedDocumentVersionForDownload(shareToken);

        return createFileResponse(version, false);
    }

    @GetMapping("/shared/{shareToken}/preview")
    public ResponseEntity<Resource> previewSharedDocument(
            @PathVariable String shareToken
    ) {
        DocumentVersion version =
                documentShareService.getSharedDocumentVersionForPreview(shareToken);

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
                log.warn("Không thể chuyển {} sang PDF khi xem chia sẻ công khai: {}", version.getOriginalFilename(), e.getMessage());
            }
        }

        return createFileResponse(version, true);
    }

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