package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.time.LocalDateTime;
import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class MessageResponse {

    private Integer id;

    private String senderRole;

    private String content;

    private LocalDateTime sentAt;

    private List<SourceResponse> sources;
}