package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiFeedbackRequest;
import com.example.qlytailieuAI.qlytailieuAI.entity.AiFeedback;
import com.example.qlytailieuAI.qlytailieuAI.entity.Message;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.repository.AiFeedbackRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.MessageRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class AiFeedbackService {

    private final MessageRepository messageRepository;
    private final AiFeedbackRepository aiFeedbackRepository;

    @Transactional
    public void submitFeedback(
            Integer messageId,
            AiFeedbackRequest request,
            User user
    ) {

        // 1. Kiểm tra tin nhắn có thuộc hội thoại của người dùng không.
        Message message = messageRepository
                .findByIdAndConversation_User_Id(messageId, user.getId())
                .orElseThrow(() ->
                        new AppException(ErrorCode.FORBIDDEN)
                );

        // 2. Chỉ cho phép đánh giá câu trả lời của AI.
        String senderRole = message.getSenderRole();

        if (senderRole == null
                || !(senderRole.equalsIgnoreCase("AI")
                || senderRole.equalsIgnoreCase("ASSISTANT"))) {

            throw new AppException(ErrorCode.INVALID_REQUEST);
        }

        // 3. Kiểm tra loại đánh giá.
        String rating = request.getRating()
                .trim()
                .toUpperCase(Locale.ROOT);

        if (!rating.equals("LIKE") && !rating.equals("DISLIKE")) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }

        // 4. Tìm đánh giá cũ của người dùng cho tin nhắn này.
        AiFeedback feedback = aiFeedbackRepository
                .findByMessage_IdAndUser_Id(messageId, user.getId())
                .orElseGet(() -> AiFeedback.builder()
                        .message(message)
                        .user(user)
                        .createdAt(LocalDateTime.now())
                        .build()
                );

        // 5. Cập nhật thông tin đánh giá.
        feedback.setRating(rating);
        feedback.setIsAccurate(request.getIsAccurate());
        feedback.setComment(request.getComment());

        aiFeedbackRepository.save(feedback);
    }
}