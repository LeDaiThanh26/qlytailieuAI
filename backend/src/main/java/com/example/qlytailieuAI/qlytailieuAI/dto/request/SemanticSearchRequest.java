package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SemanticSearchRequest {

    @NotBlank(message = "Query không được để trống")
    private String query;

    private Integer folderId;

    private String format;

    private Integer categoryId;

    private List<Integer> documentIds;

    @Min(1)
    @Max(50)
    @Builder.Default
    private Integer topK = 10;
}