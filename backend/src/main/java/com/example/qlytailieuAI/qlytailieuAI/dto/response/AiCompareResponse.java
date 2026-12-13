package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiCompareResponse {
    private String overview;
    private List<String> similarities;
    private List<String> keyDifferences;
    private List<CriterionItem> criteriaTable;
    private String recommendation;

    @Getter
    @Setter
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CriterionItem {
        private String criterion;
        private String docAValue;
        private String docBValue;
        private String difference;
        private String status;
    }
}
