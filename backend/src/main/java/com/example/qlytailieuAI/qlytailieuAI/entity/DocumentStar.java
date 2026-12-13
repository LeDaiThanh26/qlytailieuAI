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
@Table(
        name = "TaiLieuDanhDauSao",
        uniqueConstraints = @UniqueConstraint(
                name = "UK_document_stars_doc_user",
                columnNames = {"MaTaiLieu", "MaNguoiDung"}
        )
)
public class DocumentStar {

    @Id
    @Column(name = "MaDanhDau")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(
            name = "MaTaiLieu",
            referencedColumnName = "MaTaiLieu",
            nullable = false,
            foreignKey = @ForeignKey(name = "FK_document_stars_documents")
    )
    Document document;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(
            name = "MaNguoiDung",
            referencedColumnName = "MaNguoiDung",
            nullable = false,
            foreignKey = @ForeignKey(name = "FK_document_stars_users")
    )
    User user;

    @Column(name = "NgayTao", nullable = false)
    LocalDateTime createdAt;
}
