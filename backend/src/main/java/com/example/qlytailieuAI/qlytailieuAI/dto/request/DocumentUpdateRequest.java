package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import jakarta.validation.constraints.Size;
import lombok.*;
import lombok.experimental.FieldDefaults;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class DocumentUpdateRequest {

    @Size(max = 255, message = "Tên tài liệu không được vượt quá 255 ký tự")
    String title;

    Integer folderId;

    String documentType;

    String metadata;

    @Size(max = 500, message = "Ghi chú không được vượt quá 500 ký tự")
    String notes;

    String description;

    Boolean moveToRoot;
}