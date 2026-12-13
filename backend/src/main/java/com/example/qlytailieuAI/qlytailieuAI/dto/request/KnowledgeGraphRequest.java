package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import lombok.Data;

import java.util.List;

@Data
public class KnowledgeGraphRequest {
    private Integer folderId;
    private Integer categoryId;
    private List<Integer> documentIds;
    private Integer maxDocuments;
}
