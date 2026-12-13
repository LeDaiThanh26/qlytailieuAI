package com.example.qlytailieuAI.qlytailieuAI.controller;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.ApiResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.CreateConversationRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.UpdateConversationRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.ConversationResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.MessageResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.service.ConversationService;
import com.example.qlytailieuAI.qlytailieuAI.service.CurrentUserService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/conversations")
@RequiredArgsConstructor
public class ConversationController {

    private final ConversationService conversationService;
    private final CurrentUserService currentUserService;

    @PostMapping
    public ApiResponse<ConversationResponse> create(
            @Valid @RequestBody CreateConversationRequest request
    ) {

        User user = currentUserService.getCurrentUser();

        ConversationResponse result =
                conversationService.create(request, user);

        return ApiResponse.<ConversationResponse>builder()
                .code(1000)
                .message("Tạo cuộc hội thoại thành công")
                .data(result)
                .build();
    }

    @GetMapping
    public ApiResponse<List<ConversationResponse>> getMyConversations() {

        User user = currentUserService.getCurrentUser();

        List<ConversationResponse> result =
                conversationService.getMyConversations(user);

        return ApiResponse.<List<ConversationResponse>>builder()
                .code(1000)
                .message("Lấy danh sách hội thoại thành công")
                .data(result)
                .build();
    }

    @GetMapping("/{conversationId}")
    public ApiResponse<ConversationResponse> getDetail(
            @PathVariable String conversationId
    ) {

        User user = currentUserService.getCurrentUser();

        ConversationResponse result =
                conversationService.getDetail(conversationId, user);

        return ApiResponse.<ConversationResponse>builder()
                .code(1000)
                .message("Lấy thông tin hội thoại thành công")
                .data(result)
                .build();
    }

    @PatchMapping("/{conversationId}")
    public ApiResponse<ConversationResponse> rename(
            @PathVariable String conversationId,
            @Valid @RequestBody UpdateConversationRequest request
    ) {
        User user = currentUserService.getCurrentUser();
        ConversationResponse result = conversationService.rename(conversationId, request, user);
        return ApiResponse.<ConversationResponse>builder()
                .code(1000)
                .message("Đổi tên hội thoại thành công")
                .data(result)
                .build();
    }

    @DeleteMapping("/{conversationId}")
    public ApiResponse<Void> delete(
            @PathVariable String conversationId
    ) {

        User user = currentUserService.getCurrentUser();

        conversationService.delete(conversationId, user);

        return ApiResponse.<Void>builder()
                .code(1000)
                .message("Xóa hội thoại thành công")
                .build();
    }

    @GetMapping("/{conversationId}/messages")
    public ApiResponse<List<MessageResponse>> getMessages(
            @PathVariable String conversationId
    ) {

        User user = currentUserService.getCurrentUser();

        List<MessageResponse> result =
                conversationService.getMessages(conversationId, user);

        return ApiResponse.<List<MessageResponse>>builder()
                .code(1000)
                .message("Lấy lịch sử tin nhắn thành công")
                .data(result)
                .build();
    }
}