package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DocumentCompareResponse {
    private Integer docAId;
    private String docATitle;
    private Integer docBId;
    private String docBTitle;
    private String overview;
    private List<String> similarities;
    private List<String> keyDifferences;
    private List<AiCompareResponse.CriterionItem> criteriaTable;
    private String recommendation;
}
