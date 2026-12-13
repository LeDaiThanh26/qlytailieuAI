package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiSemanticSearchResult {

    private Integer documentId;

    private String documentTitle;

    private Integer versionId;

    private Integer chunkId;

    private String content;

    private Float score;

    private Integer page;

    private List<CategoryResponse> categories;
}