package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.*;
import lombok.experimental.FieldDefaults;
import org.springframework.web.multipart.MultipartFile;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class DocumentCreationRequest {

    @NotNull(message = "File không được để trống")
    MultipartFile file;

    @NotBlank(message = "Tên tài liệu không được để trống")
    @Size(max = 255, message = "Tên tài liệu không được vượt quá 255 ký tự")
    String title;

    Integer folderId;

    String documentType;

    String metadata;

    @Size(max = 500, message = "Ghi chú không được vượt quá 500 ký tự")
    String notes;
}