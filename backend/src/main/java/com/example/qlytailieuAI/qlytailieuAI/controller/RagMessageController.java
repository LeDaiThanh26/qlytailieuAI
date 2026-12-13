package com.example.qlytailieuAI.qlytailieuAI.controller;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiFeedbackRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.ApiResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AskQuestionRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AskQuestionResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.service.AiFeedbackService;
import com.example.qlytailieuAI.qlytailieuAI.service.CurrentUserService;
import com.example.qlytailieuAI.qlytailieuAI.service.RagService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping
@RequiredArgsConstructor
public class RagMessageController {

    private final RagService ragService;
    private final AiFeedbackService aiFeedbackService;
    private final CurrentUserService currentUserService;

    @PostMapping("/conversations/{conversationId}/messages")
    public ApiResponse<AskQuestionResponse> askQuestion(
            @PathVariable String conversationId,
            @Valid @RequestBody AskQuestionRequest request
    ) {

        User user = currentUserService.getCurrentUser();

        AskQuestionResponse result = ragService.askQuestion(
                conversationId,
                request,
                user
        );

        return ApiResponse.<AskQuestionResponse>builder()
                .code(1000)
                .message("Gửi câu hỏi thành công")
                .data(result)
                .build();
    }

    @PostMapping(
            value = "/conversations/{conversationId}/messages/stream",
            produces = MediaType.TEXT_EVENT_STREAM_VALUE
    )
    public SseEmitter askQuestionStream(
            @PathVariable String conversationId,
            @Valid @RequestBody AskQuestionRequest request
    ) {
        User user = currentUserService.getCurrentUser();
        return ragService.askQuestionStream(conversationId, request, user);
    }

    @PostMapping("/messages/{messageId}/feedback")
    public ApiResponse<Void> submitFeedback(
            @PathVariable Integer messageId,
            @Valid @RequestBody AiFeedbackRequest request
    ) {

        User user = currentUserService.getCurrentUser();

        aiFeedbackService.submitFeedback(
                messageId,
                request,
                user
        );

        return ApiResponse.<Void>builder()
                .code(1000)
                .message("Gửi đánh giá thành công")
                .build();
    }
}