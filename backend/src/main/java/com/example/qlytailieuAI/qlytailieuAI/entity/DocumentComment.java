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
@Table(name = "BinhLuanTaiLieu")
public class DocumentComment {

    @Id
    @Column(name = "MaBinhLuan")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(
            name = "MaTaiLieu",
            referencedColumnName = "MaTaiLieu",
            nullable = false,
            foreignKey = @ForeignKey(name = "FK_document_comments_documents")
    )
    Document document;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(
            name = "MaNguoiDung",
            referencedColumnName = "MaNguoiDung",
            nullable = false,
            foreignKey = @ForeignKey(name = "FK_document_comments_users")
    )
    User user;

    @Column(name = "NoiDung", nullable = false, length = 2000)
    String content;

    @Column(name = "TrangThamChieu")
    Integer pageHint;

    @Column(name = "NgayTao", nullable = false)
    LocalDateTime createdAt;

    @Column(name = "NgayCapNhat")
    LocalDateTime updatedAt;
}
