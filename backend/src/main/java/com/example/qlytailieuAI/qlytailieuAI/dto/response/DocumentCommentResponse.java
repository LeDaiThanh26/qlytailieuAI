package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.time.LocalDateTime;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DocumentCommentResponse {
    private Integer id;
    private Integer documentId;
    private Integer userId;
    private String userName;
    private String userEmail;
    private boolean owner;
    private String content;
    private Integer pageHint;
    private LocalDateTime createdAt;
}
