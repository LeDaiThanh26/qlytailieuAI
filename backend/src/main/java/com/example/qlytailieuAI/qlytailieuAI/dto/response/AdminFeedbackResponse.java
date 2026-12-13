package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;
import lombok.experimental.FieldDefaults;

import java.time.LocalDateTime;
import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class AdminFeedbackResponse {

    Integer id;
    String rating;
    Boolean isAccurate;
    String comment;
    LocalDateTime createdAt;

    Integer userId;
    String userName;
    String userEmail;

    Integer messageId;
    String conversationId;
    String questionContent;
    String answerContent;
    List<String> documentTitles;
}
