package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.time.LocalDateTime;
import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DocumentSearchResponse {

    private Integer id;

    private String title;

    private String documentType;

    private String status;

    private Integer folderId;

    private String folderName;

    private Integer uploaderId;

    private String uploaderName;

    private List<CategoryResponse> categories;

    private Boolean starred;

    private LocalDateTime uploadedAt;

    private LocalDateTime updatedAt;
}