package com.example.qlytailieuAI.qlytailieuAI.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
@Entity
@Table(name = "TinNhan")
public class Message {

    @Id
    @Column(name = "MaTinNhan")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaCuocHoiThoai", referencedColumnName = "MaCuocHoiThoai",
            foreignKey = @ForeignKey(name = "FK_messages_conversations"))
    Conversation conversation;

    @Column(name = "VaiTroNguoiGui")
    String senderRole;

    @Column(name = "NoiDung", columnDefinition = "TEXT")
    String content;

    @Column(name = "ThoiDiemGui")
    LocalDateTime sentAt;

}
