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
@Table(name = "ChiaSeTaiLieu")
public class DocumentShare {

    @Id
    @Column(name = "MaChiaSe")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaTaiLieu", referencedColumnName = "MaTaiLieu",
            foreignKey = @ForeignKey(name = "FK_document_shares_documents"))
    Document document;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaNguoiChiaSe", referencedColumnName = "MaNguoiDung",
            foreignKey = @ForeignKey(name = "FK_document_shares_users_sharer"))
    User sharedByUser;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaNguoiNhan", referencedColumnName = "MaNguoiDung",
            foreignKey = @ForeignKey(name = "FK_document_shares_users_recipient"))
    User sharedToUser;

    @Column(name = "QuyenTruyCap")
    String accessLevel;

    @Column(name = "MaLenKet", length = 64)
    String shareToken;

    @Column(name = "NgayTao")
    LocalDateTime createdAt;

    @Column(name = "NgayHetHan")
    LocalDateTime expiresAt;
}
