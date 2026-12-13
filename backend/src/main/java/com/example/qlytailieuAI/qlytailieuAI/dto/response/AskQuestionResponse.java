package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AskQuestionResponse {

    private Integer messageId;

    private String answer;

    private List<SourceResponse> sources;
}